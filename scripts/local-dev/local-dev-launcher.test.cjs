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
  for (const service of ["Outbox", "InventoryExpiry"]) {
    for (const level of ["warn", "error"]) {
      const command = `
        function global:npm.cmd { Write-Output "WORKER_LOG_LEVEL=$env:LOG_LEVEL"; $global:LASTEXITCODE = 0 }
        $env:LOG_LEVEL = '${level}'
        & '${script}' -Service '${service}' -Root '${root.replaceAll("'", "''")}'
      `;
      const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", command], {
        encoding: "utf8", timeout: 20_000, windowsHide: true,
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.match(result.stdout, /WORKER_LOG_LEVEL=info/, `${service} must emit its readiness marker at inherited ${level}`);
    }
  }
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
