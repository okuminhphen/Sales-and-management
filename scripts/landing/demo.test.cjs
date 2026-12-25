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
  dom.window.eval(read("illustrations.js") + "\n" + doc.querySelector("script:not([src])").textContent);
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
});
