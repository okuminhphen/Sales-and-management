const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const root = path.resolve(__dirname, "../..");
// The launchers are for Windows PowerShell. CI runs on Linux and checks the rest.
const onWindows = { skip: process.platform !== "win32" };
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

test("PowerShell launch scripts parse without syntax errors", onWindows, () => {
  for (const relativePath of [
    "scripts/local-dev/start-local.ps1",
    "scripts/local-dev/run-service.ps1",
    "scripts/local-dev/stop-local.ps1",
    "scripts/local-dev/stop-infrastructure.ps1",
  ]) {
    const fullPath = path.join(root, relativePath);
    assert.equal(fs.existsSync(fullPath), true, `${relativePath} must exist`);
    const command = [
      "$errors = $null",
      `[void][System.Management.Automation.Language.Parser]::ParseFile('${fullPath.replaceAll("'", "''")}', [ref]$null, [ref]$errors)`,
      "if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_ }; exit 1 }",
    ].join("; ");
    const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", command], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  }
});

test("start launcher preserves independent runtime boundaries and performs preflight checks", () => {
  const source = read("scripts/local-dev/start-local.ps1");
  assert.match(source, /npm(?:\.cmd)? run infra:up/);
  assert.match(source, /\.env/);
  assert.match(source, /\.venv/);
  assert.match(source, /3000/);
  assert.match(source, /8000/);
  assert.match(source, /8080/);
  assert.match(source, /Start-Process/);

  const host = read("scripts/local-dev/run-service.ps1");
  assert.match(host, /npm(?:\.cmd)? run dev:web/);
  assert.match(host, /npm(?:\.cmd)? run dev:api/);
  assert.match(host, /uvicorn app\.main:app --reload --port 8000/);
});

test("stop scripts are state-scoped and never remove Docker volumes", () => {
  const stop = read("scripts/local-dev/stop-local.ps1");
  const infrastructure = read("scripts/local-dev/stop-infrastructure.ps1");
  assert.match(stop, /processes\.json/);
  assert.match(stop, /StartTime/);
  assert.doesNotMatch(stop, /Get-Process\s+-Name/);
  assert.doesNotMatch(`${stop}\n${infrastructure}`, /--volumes|-v\b|docker volume rm/i);
  assert.match(infrastructure, /npm(?:\.cmd)? run infra:down/);
});

test("clickable wrappers call only their matching PowerShell entrypoints", () => {
  assert.match(read("start-local.cmd"), /scripts\\local-dev\\start-local\.ps1/i);
  assert.match(read("stop-local.cmd"), /scripts\\local-dev\\stop-local\.ps1/i);
  assert.match(read("stop-infrastructure.cmd"), /scripts\\local-dev\\stop-infrastructure\.ps1/i);
});

test("managed workers expose readiness even when the inherited log level suppresses info", onWindows, () => {
  const script = path.join(root, "scripts/local-dev/run-service.ps1").replaceAll("'", "''");
  for (const service of ["Outbox", "InventoryExpiry", "StoreAssistant"]) {
    for (const level of ["warn", "error"]) {
      const command = `
        function global:npm.cmd { Write-Output "WORKER_LOG_LEVEL=$env:LOG_LEVEL $args"; $global:LASTEXITCODE = 0 }
        $env:LOG_LEVEL = '${level}'
        & '${script}' -Service '${service}' -Root '${root.replaceAll("'", "''")}'
      `;
      const result = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command], {
        encoding: "utf8", timeout: 20_000, windowsHide: true,
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.match(result.stdout, /WORKER_LOG_LEVEL=info/, `${service} must emit its readiness marker at inherited ${level}`);
      if (service === "StoreAssistant") assert.match(result.stdout, /run store-assistant:work --workspace @sales\/api/);
    }
  }
});

test("assistant preflight reports only missing settings in a temporary environment", (t) => {
  const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "launcher-settings-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const flags = ["V2_STORE_STUDIO_ENABLED", "VITE_STORE_STUDIO_ENABLED", "VITE_STORE_ASSISTANT_ENABLED"];
  const secrets = ["AI_INTERNAL_TOKEN", "GEMINI_API_KEY"];
  const settings = {
    STORE_ASSISTANT_ENABLED: '"true" # optional worker',
    ...Object.fromEntries(flags.map(key => [key, "true"])),
    AI_INTERNAL_TOKEN: '"fake-token#private"', GEMINI_API_KEY: "fake-key",
  };
  function check(changes) {
    const file = path.join(temp, ".env");
    const config = { ...settings, ...changes };
    fs.writeFileSync(file, Object.entries(config).filter(([, v]) => v !== undefined)
      .map(([key, value]) => `${key}=${value}`).join("\r\n"));
    const env = { ...process.env };
    for (const key of Object.keys(settings)) delete env[key];
    const result = spawnSync(process.execPath, [path.join(__dirname, "check-assistant.cjs"), file],
      { cwd: temp, env, encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /fake-token|fake-key|private/);
    return result.stdout.trim();
  }
  for (const flag of [undefined, "false"]) {
    assert.equal(check({ STORE_ASSISTANT_ENABLED: flag, AI_INTERNAL_TOKEN: undefined }), "disabled");
  }
  assert.equal(check({}), "enabled");
  for (const key of [...flags, ...secrets]) {
    assert.equal(check({ [key]: undefined }), key);
    assert.equal(check({ [key]: flags.includes(key) ? "false" : '"  "' }), key);
  }
  assert.equal(check({ VITE_STORE_STUDIO_ENABLED: "false", GEMINI_API_KEY: "" }), "VITE_STORE_STUDIO_ENABLED, GEMINI_API_KEY");
});

test("launcher owns the optional assistant, waits for its log and refuses a Compose duplicate", onWindows, (t) => {
  const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "launcher-workers-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const scripts = path.join(temp, "scripts/local-dev");
  fs.mkdirSync(scripts, { recursive: true });
  fs.mkdirSync(path.join(temp, "node_modules"));
  fs.mkdirSync(path.join(temp, "apps/ai-service/.venv/Scripts"), { recursive: true });
  fs.writeFileSync(path.join(temp, "apps/ai-service/.venv/Scripts/python.exe"), "");
  fs.writeFileSync(path.join(scripts, "check-database.cjs"), "process.exit(0);");
  fs.copyFileSync(path.join(__dirname, "check-assistant.cjs"), path.join(scripts, "check-assistant.cjs"));
  fs.copyFileSync(path.join(__dirname, "stop-local.ps1"), path.join(scripts, "stop-local.ps1"));
  const start = read("scripts/local-dev/start-local.ps1");
  fs.writeFileSync(path.join(scripts, "start-local.ps1"),
    start.replace("if (-not (Test-PortAvailable $port))", "if ($false)"));
  // Stub external commands in a separate PowerShell. No listeners, Docker, database or real PIDs.
  const command = `
    function global:docker.exe {
      $global:LASTEXITCODE = 0
      if ($env:DUPLICATE -eq 'yes' -and $args -contains 'ps' -and $args -contains 'store-assistant') {
        'store-assistant'
      }
    }
    function global:npm.cmd { Write-Host 'INFRA'; $global:LASTEXITCODE = 0 }
    function global:Invoke-WebRequest { @{ StatusCode = 200 } }
    function global:Get-Process { @{ StartTime = $global:started } }
    function global:taskkill.exe { $global:stopped += "STOP $args" }
    function global:Start-Process {
      param($FilePath, $ArgumentList, $WindowStyle, $RedirectStandardOutput, $RedirectStandardError, [switch]$PassThru)
      $global:nextId++
      Set-Content -LiteralPath $RedirectStandardOutput -Value 'outbox.v2.broker_ready inventory_reservation.expiry_worker_started'
      @{ Id = $global:nextId; StartTime = $global:started }
    }
    function global:Start-Sleep {
      if ($global:waited) { throw 'Missing readiness marker' }
      $global:waited = $true
      Write-Host 'WAITING_FOR_ASSISTANT'
      Set-Content -LiteralPath '.local-runtime/StoreAssistant.stdout.log' -Value 'store_assistant.worker_started'
    }
    $global:started = [DateTime]::UtcNow
    $global:stopped = @()
    $global:nextId = 900000
    & ./scripts/local-dev/start-local.ps1
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & ./scripts/local-dev/stop-local.ps1
    $global:stopped
  `;
  function launch(enabled, duplicate = false, missing = false) {
    fs.writeFileSync(path.join(temp, ".env"), [
      "STORE_ASSISTANT_ENABLED=" + enabled, "V2_STORE_STUDIO_ENABLED=true",
      "VITE_STORE_STUDIO_ENABLED=true", "VITE_STORE_ASSISTANT_ENABLED=true",
      "AI_INTERNAL_TOKEN=fake-token", missing ? "" : "GEMINI_API_KEY=fake-key",
    ].join("\n"));
    const env = { ...process.env, NODE_PATH: path.join(root, "node_modules"), DUPLICATE: duplicate ? "yes" : "no" };
    for (const key of ["STORE_ASSISTANT_ENABLED", "V2_STORE_STUDIO_ENABLED", "VITE_STORE_STUDIO_ENABLED",
      "VITE_STORE_ASSISTANT_ENABLED", "AI_INTERNAL_TOKEN", "GEMINI_API_KEY"]) delete env[key];
    const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command],
      { cwd: temp, env, encoding: "utf8", windowsHide: true, timeout: 20000 });
    assert.ifError(result.error);
    assert.doesNotMatch(result.stdout + result.stderr, /fake-token|fake-key/);
    return result;
  }
  const disabled = launch(false, false, true);
  assert.equal(disabled.status, 0, disabled.stderr || disabled.stdout);
  assert.equal(disabled.stdout.match(/STOP \/PID/g)?.length, 5, disabled.stdout);
  assert.doesNotMatch(disabled.stdout, /WAITING_FOR_ASSISTANT|StoreAssistant/);
  const enabled = launch(true);
  assert.equal(enabled.status, 0, enabled.stderr || enabled.stdout);
  assert.match(enabled.stdout, /WAITING_FOR_ASSISTANT/);
  assert.match(enabled.stdout, /STOP \/PID 900006 \/T \/F/);
  assert.match(enabled.stdout, /Da dung StoreAssistant/);
  const duplicate = launch(true, true);
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stdout, /Compose workers/);
  assert.doesNotMatch(duplicate.stdout, /INFRA/);
  const invalid = launch(true, false, true);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stdout, /GEMINI_API_KEY/);
  assert.doesNotMatch(invalid.stdout, /INFRA/);
});

test("launcher checks each saved PID and start time in real PowerShell", onWindows, (t) => {
  const base = path.join(root, ".local-runtime", "codex");
  fs.mkdirSync(base, { recursive: true });
  const temp = fs.mkdtempSync(path.join(base, "launcher-state-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));

  // Execute only the state guard. Never run the launcher, Docker or its rollback.
  const command = `
    $ErrorActionPreference = "Stop"
    $ast = [System.Management.Automation.Language.Parser]::ParseFile(
      (Join-Path $PWD "scripts/local-dev/start-local.ps1"), [ref]$null, [ref]$null)
    $guard = $ast.Find({
      param($node)
      $node -is [System.Management.Automation.Language.IfStatementAst] -and
        $node.Clauses[0].Item1.Extent.Text.Contains('Test-Path -LiteralPath $stateFile')
    }, $true)
    if (-not $guard) { throw 'Missing launcher state guard' }
    $check = [scriptblock]::Create($guard.Extent.Text)
    $stateFile = Join-Path $env:TEST_STATE_DIR "processes.json"
    function Check-State([string]$json) {
      Set-Content -LiteralPath $stateFile -Value $json -NoNewline -Encoding UTF8
      try { & $check; return 'continue' }
      catch { return $_.Exception.Message }
    }

    $start = (Get-Process -Id $PID).StartTime.ToUniversalTime()
    $exited = Start-Process -FilePath $env:TEST_NODE -ArgumentList '--version' -WindowStyle Hidden -Wait -PassThru
    $old = @{ service = 'Web'; pid = $exited.Id; startedAtUtc = $start.AddHours(-2).ToString('O') }
    $reused = @{ service = 'Api'; pid = $PID; startedAtUtc = $start.AddHours(-1).ToString('O') }
    $active = @{ service = 'Outbox'; pid = $PID; startedAtUtc = $start.ToString('O') }
    [ordered]@{
      stopped = Check-State (ConvertTo-Json -InputObject $old)
      reused = Check-State (ConvertTo-Json -InputObject @($reused))
      stale = Check-State (ConvertTo-Json -InputObject @($old, $reused))
      running = Check-State (ConvertTo-Json -InputObject $active)
      mixed = Check-State (ConvertTo-Json -InputObject @($old, $active))
      empty = Check-State ''
      broken = Check-State '[{'
      invalid = Check-State (ConvertTo-Json -InputObject @{ service = 'Api'; pid = $PID; startedAtUtc = 'invalid' })
    } | ConvertTo-Json -Compress
  `;
  for (const shell of ["powershell.exe", "pwsh.exe"]) {
    const result = spawnSync(shell, ["-NoProfile", "-NonInteractive", "-Command", command], {
      cwd: root, env: { ...process.env, TEST_STATE_DIR: temp, TEST_NODE: process.execPath },
      windowsHide: true, encoding: "utf8", timeout: 30_000,
    });
    if (shell === "pwsh.exe" && result.error?.code === "ENOENT") continue;
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const cases = JSON.parse(result.stdout);
    for (const name of ["stopped", "reused", "stale"]) {
      assert.equal(cases[name], "continue", shell + " " + name + ": " + cases[name]);
    }
    for (const name of ["running", "mixed"]) {
      assert.match(cases[name], /Local service Outbox van chay; dung stop-local\.cmd truoc/);
    }
    for (const name of ["empty", "broken", "invalid"]) assert.match(cases[name], /processes\.json/);
  }
});
