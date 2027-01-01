"use strict";
const test = require("node:test");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { JSDOM } = require("jsdom"),
  path = require("node:path");
const dir = path.resolve(__dirname, "../../apps/landing");
function read(file) {
  return fs.readFileSync(path.join(dir, file), "utf8");
}
function harness() {
  const dom = new JSDOM(read("studio.html"), {
    runScripts: "outside-only",
    url: "http://localhost/studio.html",
  });
  const win = dom.window,
    doc = win.document;
  win.scrollTo = () => {};
  win.HTMLElement.prototype.scrollIntoView = () => {};
  win.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  win.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const errors = [];
  win.addEventListener("error", (e) => errors.push(e.message));
  win.eval(["illustrations.js", "catalog.js", "studio.js"].map(read).join("\n"));
  const el = (q) => doc.querySelector(q),
    act = (s, k) => {
      const b = el('[data-do="' + s + '"]'.replace("]", k == null ? "]" : '][data-id="' + k + '"]'));
      assert.ok(b, s);
      b.click();
      assert.deepEqual(errors, []);
    },
    inp = (s, t) => {
      el(s).value = t;
      el(s).dispatchEvent(new win.Event("input", { bubbles: true }));
    },
    change = (s, t) => {
      inp(s, t);
      el(s).dispatchEvent(new win.Event("change", { bubbles: true }));
    },
    send = (s) => {
      el(s).requestSubmit();
      assert.deepEqual(errors, []);
    };
  const data = (user) => JSON.parse(win.localStorage.getItem("happyshop.preview.2026.2." + user));
  const hash = (h) => {
    win.history.replaceState(null, "", "#" + h);
    win.dispatchEvent(new win.HashChangeEvent("hashchange"));
  };
  return { act, change, el, inp, send, hash, data, doc, win };
}

["fashion", "electronics", "furniture", "general"].forEach((key, j) =>
  test("Create, revise, save and sell in " + key, (t) => {
    const { win, el, doc, act, send, inp, hash, data } = harness();
    t.after(() => win.close());
    hash("create");
    act("sample", j);
    send("#description");
    assert.equal(el("#sector").value, String(j));
    assert.equal(el("#brand").value, ["Mây", "VOLT", "Nếp", "Góc Phố"][j]);
    send("#identity");
    assert.equal(doc.querySelectorAll(".ideas article").length, 3);
    act("auto");
    act("page", 1);
    act("filter", 0);
    act("item", j === 2 ? 1 : 0);
    act("device", 1);
    act("variant", 1);
    inp("#edit", "Đổi nền sang xanh lá");
    send("#editForm");
    assert.equal(el("#site").style.getPropertyValue("--wash"), "#e0e9dd");
    act("undo");
    inp("#edit", "Đổi tiêu đề thành “Bộ sưu tập Mùa Thu”");
    send("#editForm");
    assert.ok(el("#site").textContent.includes("Bộ sưu tập Mùa Thu"));
    act("save");
    assert.equal(data("anh").at(-1).live, null);
    act("publish");
    act("approve");
    if (j === 3) {
      act("item", 3);
      act("add");
      act("close");
      act("page", 1);
      act("filter", 2);
      act("item", 2);
      act("variant", 1);
      act("add");
      act("close");
      act("page", 1);
    }
    act("item", 1);
    act("variant", 1);
    act("add");
    act("checkout");
    act("manage");
    act("deliver", 0);
    let shop = data("anh").at(-1);
    assert.equal(shop.orders[0].status, "completed");
    assert.equal(shop.stock[1][1], 3);
    if (j === 3) {
      assert.equal(shop.orders[0].lines.length, 3);
      assert.equal(shop.orders[0].total, 10078000);
    }
    act("buyer");
    act("item", 0);
    act("add");
    act("checkout");
    act("manage");
    act("cancelOrder", 0);
    assert.equal(data("anh").at(-1).stock[0][0], 5);
    act("stock", 1);
    inp("#stockForm input", "13");
    send("#stockForm");
    assert.equal(data("anh").at(-1).stock[1][0], 13);
    act("resume");
    act("tone", "den");
    act("save");
    assert.notEqual(data("anh").at(-1).live.tone, "den");
    assert.equal(data("anh")[0].orders.length, 0);
  }),
);

test("Changing owner hides the previous portfolio and keeps orders separate", (t) => {
  const { win, el, doc, act, change, hash, data } = harness();
  t.after(() => win.close());
  hash("stores");
  act("buyer", 0);
  act("item", 0);
  act("add");
  act("close");
  change("#owner", "nam");
  assert.equal(doc.querySelectorAll(".shops article").length, 1);
  assert.ok(!el("#root").textContent.includes("VOLT"));
  act("buyer", 0);
  act("item", 0);
  act("add");
  act("checkout");
  act("manage");
  assert.equal(data("nam")[0].orders.length, 1);
  assert.equal(data("anh").length, 2);
  assert.equal(data("anh")[0].cart.length, 1);
  assert.equal(data("anh")[0].orders.length, 0);
});
test("Manual template, escaped shop name and free-form watch request", (t) => {
  const { win, el, doc, act, send, inp, change, hash } = harness();
  t.after(() => win.close());
  hash("manual");
  change("#sector", "2");
  inp("#brand", "<img src=x onerror=alert()>");
  inp("#slug", "demo-1");
  send("#identity");
  act("choose", 1);
  assert.equal(doc.querySelectorAll("#root img").length, 0);
  hash("create");
  inp(
    "#brief",
    "Tôi bán đồng hồ thông minh, tên shop là Mộc Watch. Tôi muốn trang màu đen và dễ so sánh cấu hình.",
  );
  send("#description");
  assert.equal(el("#brand").value, "Mộc Watch");
  assert.equal(el("#sector").value, "1");
  send("#identity");
  act("auto");
  assert.ok(el("#site").textContent.includes("Volt Watch"));

  hash("create");
  inp("#brief", "Shop bán giày dép, quần áo và điện thoại, tên shop là Sao Mai.");
  send("#description");
  assert.equal(el("#sector").value, "3");
});
// Run classic scripts in document order, including the original inline version.
function runLanding(win) {
  const scripts = [...win.document.scripts].map((script) =>
    script.hasAttribute("src") ? read(script.getAttribute("src")) : script.textContent,
  );
  win.eval(scripts.join("\n"));
}
function landing(t) {
  const dom = new JSDOM(read("index.html"), { runScripts: "outside-only" });
  t.after(() => dom.window.close());
  return dom.window;
}
function catalog(win) {
  return JSON.parse(win.eval(read("catalog.js") + "\nJSON.stringify(sectors)"));
}

test("Landing assets and examples work without a remote service", (t) => {
  const source = read("index.html");
  const dom = new JSDOM(source, { runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  for (const link of doc.querySelectorAll("[href],[src]")) {
    const ref = link.getAttribute("href") || link.getAttribute("src");
    const target = ref.split("#")[0];
    if (target) assert.ok(fs.existsSync(path.resolve(dir, target)), ref);
  }
  runLanding(dom.window);
  const buttons = doc.querySelectorAll(".switch button");
  assert.equal(buttons.length, 4);
  buttons.forEach((b, i) => {
    b.click();
    assert.equal(doc.getElementById("brand").textContent, ["Mây", "VOLT", "Nếp", "Góc Phố"][i]);
  });
});
test("No file of the landing asks another host for anything", () => {
  const files = fs.readdirSync(dir).filter((file) => /\.(html|css|js)$/.test(file));
  assert.ok(files.length >= 8);
  for (const file of files) {
    const calls = read(file)
      .replaceAll("http://www.w3.org/2000/svg", "")
      .match(/(?:https?:|["'(=]\s*)\/\/[\w.-]+|\b(?:fetch|importScripts|import)\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/g);
    assert.deepEqual(calls ?? [], [], file);
  }

  const fonts = read("base.css").match(/@font-face\s*\{[^}]*\}/g) ?? [];
  assert.ok(fonts.length > 0);
  const weights = new Map();
  for (const face of fonts) {
    assert.match(face, /font-family:\s*["']Be Vietnam Pro["']/);
    assert.match(face, /font-display:\s*swap/);
    const [, file, subset, weight] = face.match(/url\(["']?(fonts\/be-vietnam-pro-(latin|vietnamese)-(\d+)-normal\.woff2)["']?\)/) ?? [];
    assert.ok(file && fs.existsSync(path.join(dir, file)), face);
    assert.equal(fs.readFileSync(path.join(dir, file)).subarray(0, 4).toString(), "wOF2");
    assert.equal(face.match(/font-weight:\s*(\d+)/)?.[1], weight);
    if (!weights.has(weight)) weights.set(weight, []);
    weights.get(weight).push(subset);
  }
  for (const subsets of weights.values()) assert.deepEqual(subsets.sort(), ["latin", "vietnamese"]);
  assert.match(read("fonts/OFL.txt"), /SIL OPEN FONT LICENSE/i);
});

test("Landing states the limits of the trial and avoids unverified claims", (t) => {
  const win = landing(t);
  const doc = win.document;
  const check = () => {
    const body = doc.body.cloneNode(true);
    body.querySelectorAll("script, style, [hidden]").forEach((node) => node.remove());
    const text = [doc.title, doc.querySelector('meta[name="description"]').content, body.textContent,
      ...Array.from(body.querySelectorAll("[aria-label]"), (node) => node.getAttribute("aria-label")),
    ].join(" ").replace(/\s+/g, " ");
    assert.doesNotMatch(text, /★|[45][.,][89] sao|Minh Anh|Hoàng Nam|(?:24|18|16|42) sản phẩm mẫu|5 phút|100\s*%|(?:^|\s)0\s*[đ₫]|miễn phí|không giới hạn|tuyệt đối|04\+|2026|live preview|platform|tenant|storefront|IPN|idempotent|realtime|checkout|lookbook|trending|0[123] ·/i);
    const intro = body.querySelector("main section").textContent.replace(/\s+/g, " ");
    assert.match(intro, /dữ liệu mẫu/i);
    assert.match(intro, /không phát sinh đơn.*tiền thật/i);
    assert.match(intro, /từ khóa.*không dùng mô hình AI/i);
  };
  check();
  runLanding(win);
  for (const button of doc.querySelectorAll(".switch button, #filters button")) {
    button.click();
    check();
  }
});

test("The main copy and all four shop links work before scripts run", (t) => {
  const win = landing(t);
  const doc = win.document;
  assert.equal(doc.querySelectorAll("h1").length, 1);
  assert.ok(doc.querySelector("main#main h1"));
  assert.ok(doc.querySelector('body > a[href="#main"]'));
  assert.ok(doc.querySelector('main section a[href="studio.html"]'));
  assert.equal(doc.querySelectorAll("#how li").length, 3);
  for (const { key, brand } of catalog(win)) {
    const card = doc.querySelector('#shops a[href="studio.html#' + key + '"]');
    assert.equal(card?.querySelector("h3")?.textContent.trim(), brand);
    assert.ok(!card.closest("[hidden]"));
  }
  assert.equal(doc.querySelectorAll("script:not([src])").length, 0);
  assert.ok(doc.querySelector('script[src="landing.js"]'));
});

test("Landing links resolve locally and open the intended screen in Studio", (t) => {
  const win = landing(t);
  const studio = harness();
  t.after(() => studio.win.close());
  const sectors = catalog(win);
  const seen = new Set();
  function verify() {
    for (const link of win.document.querySelectorAll("[href], [src]")) {
      const ref = link.getAttribute("href") ?? link.getAttribute("src");
      if (seen.has(ref)) continue;
      seen.add(ref);
      const [file, hash] = ref.split("#");
      if (file) {
        assert.equal(path.dirname(path.resolve(dir, file)), dir, ref);
        assert.ok(fs.statSync(path.resolve(dir, file)).isFile(), ref);
      }
      if (file !== "studio.html") {
        if (hash) assert.ok(win.document.getElementById(hash), ref);
        continue;
      }
      studio.hash(hash ?? "");
      if (hash === "manual") assert.ok(studio.el("#identity"));
      else if (hash === "stores") assert.ok(studio.el(".shops"));
      else if (hash) {
        const sector = sectors.find((item) => item.key === hash);
        assert.ok(sector, ref);
        assert.equal(studio.el("#brief").value, sector.sample);
      } else assert.equal(studio.el("#brief").value, "");
    }
  }
  verify();
  runLanding(win);
  for (const button of win.document.querySelectorAll(".switch button, #filters button")) {
    button.click();
    verify();
  }
  for (const target of ["#main", "#how", "studio.html", "studio.html#manual", "studio.html#stores"]) {
    assert.ok(seen.has(target), target);
  }
});

test("Preview and industry filters show the right shops, products, prices and pressed states", (t) => {
  const win = landing(t);
  const doc = win.document;
  const sectors = catalog(win);
  runLanding(win);
  const press = (group, key) => {
    const buttons = [...doc.querySelectorAll(group + '[role="group"] button')];
    const button = buttons.find((item) => item.dataset.sector === key);
    assert.ok(button, group + " " + key);
    button.click();
    for (const item of buttons) assert.equal(item.getAttribute("aria-pressed"), String(item === button));
  };
  const price = (p) => p[3].toLocaleString("vi-VN") + " ₫";
  for (const sector of sectors) {
    press(".switch", sector.key);
    assert.equal(doc.querySelector("#brand").textContent, sector.brand);
    assert.equal(doc.querySelector("#headline").textContent, sector.heading);
    assert.equal(doc.querySelector("#preview-link").getAttribute("href"), "studio.html#" + sector.key);
    const shown = sector.products.find((p) => p[0] === doc.querySelector("#name").textContent);
    assert.ok(shown);
    assert.equal(doc.querySelector("#price").textContent, price(shown));
    assert.ok(doc.querySelector("#picture svg"));
    press("#filters", sector.key);
    const shops = [...doc.querySelectorAll("#shops a:not([hidden]) h3")];
    assert.deepEqual(shops.map((node) => node.textContent), [sector.brand]);
    const cards = [...doc.querySelectorAll("#products article")];
    assert.equal(cards.length, sector.products.length);
    for (const [i, product] of sector.products.entries()) {
      assert.equal(cards[i].querySelector("h3").textContent, product[0]);
      assert.equal(cards[i].querySelector("strong").textContent, price(product));
      assert.match(cards[i].textContent, new RegExp(sector.brand));
    }
    assert.match(doc.querySelector('#results[role="status"]').textContent, new RegExp("1 shop.*" + cards.length + " sản phẩm"));
  }
  press("#filters", "all");
  assert.equal(doc.querySelectorAll("#shops a:not([hidden])").length, sectors.length);
  assert.equal(doc.querySelectorAll("#products article").length, sectors.length);
  assert.match(doc.querySelector("#results").textContent, /4 shop.*4 sản phẩm/);
});

test("Only six product cards switch the desktop grid to three columns, regardless of SVG children", (t) => {
  const win = landing(t);
  const doc = win.document;
  const style = doc.createElement("style");
  style.textContent = read("landing.css");
  doc.head.append(style);
  runLanding(win);
  const grid = doc.querySelector("#products");
  assert.ok(grid.querySelector("svg :nth-child(6)"), "Exercise the nested SVG selector regression");
  for (const key of ["all", "general", "fashion", "electronics", "furniture"]) {
    doc.querySelector('#filters button[data-sector="' + key + '"]').click();
    const columns = key === "general" ? 3 : 4;
    assert.equal(win.getComputedStyle(grid).gridTemplateColumns, "repeat(" + columns + ", minmax(0, 1fr))", key);
  }
});

test("Studio describes the keyword-based trial without promising AI", (t) => {
  const { win, doc, hash, act, send } = harness();
  t.after(() => win.close());
  assert.equal(doc.title, "HappyShop Studio · Thử tạo cửa hàng online");
  hash("create");
  act("sample", 0);
  send("#description");
  send("#identity");
  assert.ok(doc.querySelector(".ideas .tag"));
  assert.doesNotMatch(doc.body.textContent, /\bAI gợi ý|tạo cửa hàng với AI/i);
});

test("Manual button enters manual mode, dark mini preview keeps contrast, and editor updates in place (FE-19)", (t) => {
  const { win, doc, el, act, send, inp, change, hash } = harness();
  t.after(() => win.close());

  // 1. Clicking "Tự chọn mẫu" enters manual=true (no assistant bubble/tag/auto button).
  hash("create");
  act("manual");
  assert.equal(doc.querySelector(".answer"), null);
  change("#sector", "0");
  inp("#brand", "Thủ Công");
  inp("#slug", "thu-cong");
  send("#identity");
  assert.equal(doc.querySelector(".ideas .tag"), null);
  assert.equal(doc.querySelector('[data-do="auto"]'), null);

  // 2. Dark tone ("den") sets white --text on step 3 mini preview and studio.css uses it.
  hash("create");
  inp("#brief", "Tôi bán đồng hồ thông minh, tên shop là Mộc Watch. Tôi muốn trang màu đen.");
  send("#description");
  send("#identity");
  const mini = doc.querySelector(".mini");
  assert.equal(mini.style.getPropertyValue("--text"), "#fff");
  assert.match(read("studio.css"), /\.mini-cover\s*\{[^}]*color:\s*var\(--text,\s*var\(--ink\)\)/);

  // 3. Step 4 edits preserve the .chat live-region node, open <details>, and active focus.
  act("auto");
  const chatNode = doc.querySelector(".chat");
  const details = doc.querySelector(".assistant details");
  details.open = true;
  const swatch = doc.querySelector('.swatches button[data-id="la"]');
  swatch.focus();
  swatch.click();
  assert.equal(doc.querySelector(".chat"), chatNode);
  assert.equal(details.open, true);
  assert.equal(doc.activeElement, swatch);
  assert.equal(swatch.getAttribute("aria-pressed"), "true");
  change("#layout", "1");
  assert.equal(doc.querySelector(".chat"), chatNode);
  assert.equal(details.open, true);
  act("undo");
  assert.equal(doc.querySelector(".chat"), chatNode);
});

test("Studio modal manages focus, duplicate slug offers back button, and a11y/metrics rules hold (FE-32, FE-36)", (t) => {
  const { win, doc, el, act, send, inp, change, hash } = harness();
  t.after(() => win.close());

  // studio.html skip link and noscript fallback
  assert.ok(doc.querySelector('a.skip[href="#root"]'));
  assert.ok(doc.querySelector("noscript"));

  // studio.css metrics grid uses minmax(0, ...) and overflow-wrap: anywhere to prevent 360px clipping
  const studioCss = read("studio.css");
  assert.match(studioCss, /\.metrics\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(studioCss, /@media\s*\(max-width:\s*640px\)[\s\S]*\.metrics\s*\{[^}]*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1\.6fr\)\s+minmax\(0,\s*1fr\)/);

  // Modal focus stays on #modal-title across add/remove/checkout and restores on close
  hash("stores");
  act("buyer", 0);
  act("item", 0);
  act("add");
  assert.equal(doc.activeElement.id, "modal-title");
  act("remove", 0);
  assert.equal(doc.activeElement.id, "modal-title");
  el("#modal").close();
  el("#modal").dispatchEvent(new win.Event("close"));
  assert.equal(doc.activeElement, el("#root"));

  // Modal opened from a live button restores focus to that opener on close
  act("manage");
  const publishButton = doc.querySelector('[data-do="publish"]');
  publishButton.focus();
  act("publish");
  assert.equal(el("#modal").open, true);
  assert.equal(doc.activeElement.id, "modal-title");
  el("#modal").close();
  el("#modal").dispatchEvent(new win.Event("close"));
  assert.equal(doc.activeElement, publishButton);

  // Step 3 offers [data-do="basics"] returning to confirmBasics, and duplicate slug from another owner's localStorage is blocked
  const domDup = new JSDOM(read("studio.html"), {
    runScripts: "outside-only",
    url: "http://localhost/studio.html#manual",
  });
  const winDup = domDup.window,
    docDup = winDup.document;
  t.after(() => winDup.close());
  winDup.scrollTo = () => {};
  winDup.HTMLElement.prototype.scrollIntoView = () => {};
  winDup.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  winDup.HTMLDialogElement.prototype.close = function () { this.open = false; };
  winDup.localStorage.setItem(
    "happyshop.preview.2026.2.nam",
    JSON.stringify([{ name: "Khác", slug: "slug-trung", index: 0, draft: { layout: 0, tone: "kem", lead: 0, headline: "Khác", facts: false }, live: null, orders: [], cart: [], stock: [[1]] }]),
  );
  winDup.eval(["illustrations.js", "catalog.js", "studio.js"].map(read).join("\n"));
  docDup.querySelector("#sector").value = "0";
  docDup.querySelector("#sector").dispatchEvent(new winDup.Event("change", { bubbles: true }));
  docDup.querySelector("#brand").value = "Mới";
  docDup.querySelector("#slug").value = "slug-trung";
  docDup.querySelector("#identity").requestSubmit();
  assert.match(docDup.querySelector("#error").textContent, /đã được dùng/);
  docDup.querySelector("#slug").value = "slug-moi";
  docDup.querySelector("#identity").requestSubmit();
  assert.ok(docDup.querySelector('[data-do="basics"]'));
  docDup.querySelector('[data-do="basics"]').click();
  assert.ok(docDup.querySelector("#identity"));
  assert.equal(docDup.querySelector("#slug").value, "slug-moi");
  // Both index.html and studio.html load shared base.css, which hides .skip until focused
  assert.match(read("index.html"), /<link\s+rel="stylesheet"\s+href="base\.css"/);
  assert.match(read("studio.html"), /<link\s+rel="stylesheet"\s+href="base\.css"/);
  assert.match(read("base.css"), /\.skip\s*\{[^}]*position:\s*absolute[^}]*transform:\s*translateY\(-/s);
  assert.match(read("base.css"), /\.skip:focus\s*\{[^}]*transform:\s*none/s);
  assert.doesNotMatch(read("landing.css"), /\.skip\b/);
  assert.match(read("landing.css"), /\.featured\s*\{[^}]*flex-wrap:\s*wrap/);
});

test("Studio initializes active owner from restored #owner select value (HYP-12)", (t) => {
  const html = read("studio.html").replace('<option value="nam">', '<option value="nam" selected>');
  const dom = new JSDOM(html, { url: "http://127.0.0.1/studio.html#stores", runScripts: "outside-only" });
  const win = dom.window;
  t.after(() => win.close());
  win.scrollTo = () => {};
  win.HTMLElement.prototype.scrollIntoView = () => {};
  win.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  win.HTMLDialogElement.prototype.close = function () { this.open = false; };
  win.eval(["illustrations.js", "catalog.js", "studio.js"].map(read).join("\n"));
  assert.equal(win.document.getElementById("owner").value, "nam");
  assert.match(win.document.getElementById("root").textContent, /Sóng/);
});
