"use strict";
const $ = (id) => document.getElementById(id);
const root = $("root");
const btn = (action, text, css = "outline", id = "") =>
  `<button type="button" class="btn ` +
  css +
  `" data-do="` +
  action +
  `" data-id="` +
  id +
  `">` +
  text +
  `</button>`;
const chip = (action, text, id, active) =>
  `<button type="button" class="pill" data-do="${action}" data-id="${id}" aria-pressed="${active}">${text}</button>`;
function example(name, slug, index) {
  const d = defaultLayout(index, "");
  const shop = shopRecord(name, slug, index, d);
  shop.live = clone(d);
  return shop;
}
const profiles = {
  anh: [example("Bờ Cát", "bo-cat", 0), example("Góc Nhà", "goc-nha", 2)],
  nam: [example("Sóng", "song-tech", 1)],
};
const storageKey = (user) => "happyshop.preview.2026.2." + user;
let owner =
    $("owner")?.value && Object.prototype.hasOwnProperty.call(profiles, $("owner").value)
      ? $("owner").value
      : "anh",
  active = null,
  scene = "",
  form = {},
  temp = null,
  log = [],
  previous = [],
  view = {},
  synced = {};
function load(user) {
  try {
    const raw = localStorage.getItem(storageKey(user));
    if (raw !== null) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) profiles[user] = list;
    }
    synced[user] = raw;
  } catch {
    $("storage").textContent = "Đang dùng bộ nhớ tạm. Đóng tab sẽ mất thay đổi.";
  }
}
for (const user of Object.keys(profiles)) load(user);
function persist() {
  try {
    const k = storageKey(owner);
    if (localStorage.getItem(k) !== synced[owner]) {
      load(owner);
      active = null;
      closeDialog();
      dashboard();
      $("alert").textContent =
        "Shop vừa được cập nhật ở tab khác. Đã nạp lại dữ liệu, hãy kiểm tra trước khi thử lại.";
      return false;
    }
    const raw = JSON.stringify(profiles[owner]);
    localStorage.setItem(k, raw);
    synced[owner] = raw;
  } catch {
    $("storage").textContent = "Không lưu được trên ổ đĩa. Dữ liệu chỉ có trong tab này.";
  }
  return true;
}
const owned = () => active !== null && profiles[owner].includes(active);
const newView = () => ({ page: 0, item: 0, choice: 0, filter: -1, phone: false });
function show(html, scroll = true) {
  $("alert").textContent = "";
  root.innerHTML = html;
  root.classList.toggle("wide", scene === "editor");
  if (scroll) {
    window.scrollTo({ top: 0, behavior: "instant" });
    root.focus({ preventScroll: true });
  }
}
let opener = null;
function modal(title, body) {
  $("inside").innerHTML =
    `<div class="row"><h2 id="modal-title" tabindex="-1">${title}</h2>${btn("close", "Đóng ×", "plain")}</div>${body}`;
  if (!$("modal").open) {
    opener = document.activeElement;
    $("modal").showModal();
  }
  $("modal-title").focus({ preventScroll: true });
}
function closeDialog() {
  if ($("modal").open) $("modal").close();
}
function steps(index) {
  return (
    '<ol class="steps">' +
    ["Mô tả", "Xác nhận", "Chọn phương án", "Xem thử"]
      .map(
        (title, i) =>
          `<li ${i === index ? 'aria-current="step"' : ""}>${i < index ? "✓" : i + 1}　${title}</li>`,
      )
      .join("") +
    "</ol>"
  );
}
const head = (n, title, sub) => steps(n) + `<div class="center"><h1>${title}</h1><p>${sub}</p></div>`;
function begin(index = -1, brief = "") {
  active = null;
  log = [];
  previous = [];
  scene = "start";
  temp = null;
  form = { index, brief: index >= 0 ? sectors[index].sample : brief, manual: false };
  show(
    head(
      0,
      "Bạn muốn mở cửa hàng gì?",
      "Kể cho trợ lý về sản phẩm và phong cách bạn thích, hoặc chọn một ví dụ bên dưới.",
    ) +
      `<section class="intake">
  <form id="description" class="pad panel">
   <label for="brief"><span class="spark">✦</span> Trợ lý thiết kế <small>· Mô phỏng</small></label>
   <textarea id="brief" maxlength="2000" required rows="3" placeholder="Ví dụ, tôi bán đồng hồ thông minh, tên shop là Mộc Watch. Tôi muốn trang màu đen và dễ so sánh cấu hình.">${safe(form.brief)}</textarea>
   <div class="row">${btn("manual", "Tự chọn mẫu", "plain")}<button class="btn primary">Nhận gợi ý&ensp;→</button></div>
  </form>
  <div class="row samples-title"><h2>Thử một tình huống</h2><small>4 giải pháp bán lẻ</small></div>
  <div class="cards four">${sectors
    .map(
      (
        s,
        j,
      ) => `<button type="button" class="sample panel" data-do="sample" data-id="${j}" aria-pressed="${j === index}">
   <div class="drawing tone${j}">${illustration(s.feature, ["#bd793b", "#829aa9", "#93976b"][j])}</div>
   <div class="pad"><h3>${s.name}</h3><p>${["Quần áo, túi xách và phụ kiện", "Điện thoại và đồng hồ", "Sofa và bàn trà cho căn hộ nhỏ", "Giày dép, quần áo, điện tử và tạp hóa"][j]}</p><strong>Dùng ví dụ này&ensp;↗</strong></div>
  </button>`,
    )
    .join("")}</div>
 </section>`,
  );
}
function intake(brief, manual) {
  const i = manual ? -1 : suggestIndustry(brief);
  let name = brief
    .match(
      /(?:\btên(?:\s+(?:cửa hàng|shop|thương hiệu))?(?:\s+là)?|\bshop\s+là)\s*[:=]?\s*["“]?([^,.“”"!?;\n]+)/iu,
    )?.[1]
    ?.split(/\s+(?:và|bán|chuyên|cho|với|phong cách|muốn|màu)\s/i)[0]
    ?.trim();
  if (!name && i >= 0) name = sectors[i].brand;
  form = { brief, index: i, name: name || "", manual };
  form.slug = slugify(form.name);
  if (form.slug && form.slug.length < 3) form.slug += "-shop";
  const base = form.slug.slice(0, 42).replace(/-+$/, "");
  let serial = 2;
  while (
    form.slug &&
    Object.values(profiles)
      .flat()
      .some((shop) => shop.slug === form.slug)
  )
    form.slug = base + "-" + serial++;
  confirmBasics();
}
function confirmBasics() {
  scene = "confirm";
  const ready = form.index >= 0;
  show(
    head(
      1,
      "Xác nhận cửa hàng",
      form.manual
        ? "Chọn ngành để xem các mẫu có sẵn."
        : "Bạn có thể sửa gợi ý trước khi xem ba phương án.",
    ) +
      `<form id="identity" class="narrow panel pad stack">
 ${form.manual ? "" : `<div class="answer"><b>✦ Trợ lý</b><p>${ready ? "Mình gợi ý nhóm " + sectors[form.index].name + ". Bạn muốn dùng tên và địa chỉ này chứ?" : "Mình chưa xác định được một ngành chính. Bạn chọn nhóm gần nhất để mình gợi ý bố cục nhé."}</p></div>`}
 <label>Giải pháp<select id="sector" required><option value="">Chọn một trong bốn giải pháp</option>${sectors.map((s, n) => `<option value="${n}" ${n === form.index ? "selected" : ""}>${s.name}</option>`).join("")}</select></label>
 <label>Tên cửa hàng<input id="brand" value="${safe(form.name)}" required minlength="2" maxlength="100" placeholder="Tên thương hiệu của bạn"></label>
 <label>Địa chỉ cửa hàng <span class="muted">· Ví dụ /s/may-studio</span><span class="url"><span>/s/</span><input id="slug" value="${safe(form.slug)}" required maxlength="48" placeholder="may-studio"></span></label>
 <p class="error" role="alert" id="error"></p>
 <div class="row">${btn("back", "←&ensp;Quay lại", "plain")}<button class="btn primary">Xem 3 phương án&ensp;→</button></div>
 </form>`,
  );
}
function options() {
  scene = "options";
  const s = sectors[form.index],
    d = defaultLayout(form.index, form.brief);
  show(
    head(
      2,
      "Ba cách trình bày cho " + safe(form.name),
      form.manual
        ? "Chọn mẫu bạn thích. Bạn vẫn có thể nhờ trợ lý chỉnh tiếp."
        : "Cùng một cửa hàng, ba cách giúp khách tìm sản phẩm.",
    ) +
      `<div class="cards ideas">${s.ideas
        .map(
          (
            [title, reason],
            j,
          ) => `<article class="panel ${j === d.layout && !form.manual ? "best" : ""}">
 <div class="mini" style="--wash:${themes[d.tone][1]};--text:${d.tone === "den" ? "#fff" : "#231f1b"}"><div class="mini-title">${safe(form.name)}<span>☰</span></div>${mini(s, j, d.lead)}</div>
 <div class="pad stack"><h2>${title} ${j === d.layout && !form.manual ? '<small class="tag">Trợ lý gợi ý</small>' : ""}</h2><p>${reason}</p>
 ${btn("choose", "Xem phương án " + (j + 1) + "&ensp;→", j === d.layout && !form.manual ? "primary" : "outline", j)}</div></article>`,
        )
        .join("")}</div>
 <div class="row end">${btn("basics", "←&ensp;Sửa thông tin", "plain")}${form.manual ? "" : btn("auto", "✦ Chọn giúp tôi", "primary")}</div>`,
  );
}
function mini(s, layout, first) {
  const pieces = [first, ...s.products.map((_, i) => i).filter((i) => i !== first)].map((i) =>
    illustration(...s.products[i].slice(1, 3)),
  );
  const tiles = `<div class="mini-grid">${pieces.slice(0, 3).join("")}</div>`;
  if (layout === 0) return `<div class="mini-cover"><b>${s.heading}</b>${pieces[0]}</div>${tiles}`;
  if (layout === 1)
    return `<div class="mini-filter">${[
      ["Áo", "Túi"],
      ["Điện thoại", "Đồng hồ"],
      ["≤ 120 cm", "≤ 180 cm"],
      ["Giày dép", "Tạp hóa"],
    ][sectors.indexOf(s)]
      .map((t) => `<span>${t}</span>`)
      .join("")}</div><div class="mini-large">${pieces.slice(0, 2).join("")}</div>`;
  return `<div class="mini-list">${pieces
    .slice(0, 3)
    .map(
      (a, k) =>
        `<div>${a}<b>${s.products[[first, ...s.products.map((_, i) => i).filter((i) => i !== first)][k]][0]}</b></div>`,
    )
    .join("")}</div>`;
}
function startEditor(j) {
  const d = defaultLayout(form.index, form.brief);
  d.layout = j;
  active = shopRecord(form.name, form.slug, form.index, d);
  temp = clone(d);
  scene = "editor";
  previous = [];
  view = newView();
  view.item = d.lead;
  const title = sectors[form.index].ideas[j][0];
  log = [
    [
      true,
      "Đã dựng thử “" +
        title +
        "” cho " +
        form.name +
        ". Hãy mở một sản phẩm hoặc yêu cầu mình chỉnh tiếp.",
    ],
  ];
  editor();
}
function editor(scroll = true) {
  const s = sectors[active.index];
  const examples = [
    "Đổi nền sang xanh lá",
    "Dùng ảnh lớn",
    "Đổi tiêu đề thành “Chạm vào điều mới”",
    [
      "Đưa bảng cỡ lên trước giá",
      "Đưa bảo hành lên trước giá",
      "Đưa kích thước lên trước giá",
      "Đưa thông số lên trước giá",
    ][active.index],
  ];
  if (!scroll && $("screen") && document.querySelector(".chat")) {
    const chatBox = document.querySelector(".chat");
    chatBox.innerHTML = log.map(([ai, t]) => `<p class="${ai ? "answer" : "human"}">${safe(t)}</p>`).join("");
    chatBox.scrollTop = chatBox.scrollHeight;
    document.querySelectorAll(".swatches button").forEach((sw) => {
      sw.setAttribute("aria-pressed", String(temp.tone === sw.dataset.id));
    });
    $("layout").value = String(temp.layout);
    document.querySelector('[data-do="undo"]').disabled = !previous.length;
    screen();
    return;
  }
  show(
    `<div class="row editorHead"><div><div class="overline">Bước 4 · Xem thử</div><h1>${safe(active.name)}</h1><small>${s.name} · /s/${safe(active.slug)}</small></div>
 <div class="actions">${btn("undo", "↶&ensp;Hoàn tác", "outline")}${btn("save", "Lưu bản nháp&ensp;→", "primary")}</div></div>
 <div class="workspace">
 <section class="assistant panel pad stack"><h2><span class="spark">✦</span> Trợ lý thiết kế</h2>
 <div class="chat" aria-live="polite">${log.map(([ai, t]) => `<p class="${ai ? "answer" : "human"}">${safe(t)}</p>`).join("")}</div>
 <form id="editForm"><textarea id="edit" aria-label="Yêu cầu chỉnh trang" rows="2" maxlength="300" placeholder="Thử nhập “đổi nền sang kem”…" required></textarea><div class="row"><small>Mô phỏng theo từ khóa</small><button class="btn primary">Gửi&ensp;↑</button></div></form>
 <details><summary>Gợi ý yêu cầu</summary>${examples.map((x, n) => btn("suggest", x, "suggest", n)).join("")}</details>
 <hr><label>Bố cục<select id="layout">${s.ideas.map((idea, n) => `<option value="${n}" ${n === temp.layout ? "selected" : ""}>${idea[0]}</option>`).join("")}</select></label>
 <div><b>Màu chủ đạo</b><div class="swatches">${Object.entries(themes)
   .map(
     ([id, t]) =>
       `<button title="${t[0]}" aria-label="${t[0]}" aria-pressed="${temp.tone === id}" style="background:${t[1]}" data-do="tone" data-id="${id}"></button>`,
   )
   .join("")}</div></div>
 <small>Chỉ bạn thấy bản nháp. Hình ảnh, sản phẩm và giá là dữ liệu mẫu.</small></section>
 <section class="stage panel"><div id="screen"></div></section>
 </div>`,
    scroll,
  );
  document.querySelector('[data-do="undo"]').disabled = !previous.length;
  const chat = document.querySelector(".chat");
  chat.scrollTop = chat.scrollHeight;
  screen();
}
function change(fields, request, reply) {
  previous.push({ temp: clone(temp), view: clone(view) });
  Object.assign(temp, fields);
  if (fields.facts !== undefined) {
    view.page = 2;
    if (active.index === 0) {
      view.item = 0;
      view.choice = 0;
    }
  } else {
    view.page = 0;
    view.filter = -1;
    view.item = temp.lead;
    view.choice = 0;
  }
  log.push([false, request], [true, reply]);
  editor(false);
}
function revise(t) {
  const input = fold(t);
  const tone = toneOf(t),
    layout = layoutFor(t);
  const headline = t
    .match(/(?:tiêu đề|khẩu hiệu|slogan)(?:\s+(?:thành|là|sang))?\s*[:=]?\s*["“]?([^"”\n]{1,90})/i)?.[1]
    ?.trim();
  const changes = {},
    notes = [];
  if (!/xuat ban|dang luon|sua gia|doi gia|giam gia|ton kho|du lieu khach|thanh toan/.test(input)) {
    if (tone) {
      changes.tone = tone;
      notes.push("màu " + themes[tone][0]);
    }
    if (layout !== null) {
      changes.layout = layout;
      notes.push("bố cục " + sectors[active.index].ideas[layout][0]);
    }
    if (headline) {
      changes.headline = headline;
      notes.push("tiêu đề trang chủ");
    }
    if (/(bao hanh|thong so|kich thuoc|so do|bang co|bang size).*(truoc|dau|tren)/.test(input)) {
      changes.facts = true;
      notes.push("thông tin chi tiết trước giá");
    }
  }
  if (notes.length) change(changes, t, "Đã cập nhật " + notes.join(", ") + ".");
  else {
    log.push(
      [false, t],
      [
        true,
        "Bản thử hỗ trợ đổi màu, tiêu đề, bố cục và vị trí thông số. Thử “đổi nền sang kem” hoặc mở Gợi ý yêu cầu. Giá, tồn và xuất bản do chủ shop quyết định.",
      ],
    );
    editor(false);
  }
}
function screen() {
  const demo = scene === "buyer",
    s = sectors[active.index];
  const d = demo ? active.live : temp;
  const [, wash, accent] = themes[d.tone];
  const select = `<div class="tools" role="group" aria-label="Công cụ xem thử"><div>${["Trang chủ", "Danh sách", "Chi tiết"].map((t, n) => chip("page", t, n, view.page === n)).join("")}</div><div>${["Máy tính", "Điện thoại"].map((t, n) => chip("device", t, n, Number(view.phone) === n)).join("")}</div></div>`;
  const brand = `<div class="storeNav"><button data-do="page" data-id="0" class="storeName">${safe(active.name)}</button><div>${btn("page", "Sản phẩm", "tiny", 1)}${demo ? btn("cart", "Giỏ (" + active.cart.length + ")", "tiny") : ""}</div></div>`;
  let html = "";
  const list = [d.lead, ...s.products.map((p, n) => n).filter((n) => n !== d.lead)];
  const filters = [
    ["Áo", "Túi xách"],
    ["Điện thoại", "Đồng hồ"],
    ["≤ 120 cm", "≤ 160 cm", "≤ 180 cm"],
    ["Giày dép", "Quần áo", "Điện tử", "Tạp hóa", "Nội thất"],
  ][active.index];
  if (view.page === 2) {
    const p = s.products[view.item],
      k = view.choice,
      stock = active.stock[view.item][k];
    const facts = `<p class="fact">${p[6]}</p>`;
    html = `<div class="product"><div class="productArt">${illustration(p[1], p[1] === "bag" && k === 1 ? "#403e3b" : p[2], k)}</div>
  <div class="stack"><h2>${p[0]}</h2>${d.facts ? facts : ""}<strong class="price">${money(p[3] + p[7] * k)}</strong>
  ${d.facts ? "" : facts}<b>${p[4]}</b><div class="group">${p[5].map((v, j) => chip("variant", v + (active.stock[view.item][j] ? "" : " · Hết"), j, k === j)).join("")}</div>
  <b>${stock ? "Còn " + stock + " tại cửa hàng" : "Đã hết hàng"}</b>
  ${demo && stock ? btn("add", "Thêm vào giỏ", "buy") : !demo ? "<small>Lưu nháp và mở bán thử để trải nghiệm giỏ hàng.</small>" : ""}</div></div>`;
  } else {
    const home = view.page === 0,
      hero = home && d.layout === 0,
      compare = home && d.layout === 2;
    if (hero) {
      const p = s.products[d.lead];
      html = `<div class="hero"><div><span>${s.tag}</span><h2>${safe(d.headline)}</h2>${btn("item", "Khám phá ngay&ensp;→", "buy", d.lead)}</div>${illustration(p[1], p[2])}</div>`;
    } else if (home)
      html = `<div class="banner"><span>${s.ideas[d.layout][0]}</span><h2>${safe(d.headline)}</h2></div>`;
    html += '<div class="selection"><h3>' + (home ? s.tag : "Tất cả sản phẩm") + "</h3>";
    if (!home || d.layout === 1)
      html += `<div class="group">${["Tất cả", ...filters].map((t, j) => chip("filter", t, j - 1, view.filter === j - 1)).join("")}</div>`;
    let rows = list.filter(
      (n) =>
        view.filter === -1 ||
        (active.index === 3
          ? [0, 1, 2, 3, 2, 4][n] === view.filter
          : active.index === 2
            ? s.products[n][8] <= [120, 160, 180][view.filter]
            : n % 2 === view.filter),
    );
    if (compare) rows = rows.filter((n) => active.stock[n].some(Boolean));
    html += `<div class="products ${compare ? "compare" : ""}">${rows
      .map((n) => {
        const p = s.products[n];
        return `<button class="piece" data-do="item" data-id="${n}">${illustration(p[1], p[2])}<div><b>${p[0]}</b><strong>${money(p[3])}</strong>${compare ? `<small>${p[6]}</small>` : ""}${active.stock[n].some(Boolean) ? "" : "<small>Hết hàng</small>"}</div></button>`;
      })
      .join("")}</div>${rows.length ? "" : "Không có sản phẩm phù hợp."}</div>`;
  }
  $("screen").innerHTML =
    select +
    `<div class="canvas"><div id="site" class="${view.phone ? "phone" : ""} ${s.key}" style="--wash:${wash};--accent:${accent};--text:${d.tone === "den" ? "#fff" : "#231f1b"}">${brand + html}<div class="notice">${demo ? "Cửa hàng mô phỏng" : "Xem trước riêng tư"} · /s/${safe(active.slug)}</div></div></div>`;
}
function saveDraft() {
  if (!owned()) {
    if (
      Object.values(profiles)
        .flat()
        .some((s) => s.slug === active.slug)
    ) {
      return modal(
        "Trùng địa chỉ",
        `<p>Hãy quay lại bước xác nhận để chọn địa chỉ khác.</p>${btn("basics", "Quay lại bước xác nhận", "primary")}`,
      );
    }
    profiles[owner].push(active);
  }
  active.draft = clone(temp);
  if (!persist()) return;
  manage(
    "Đã lưu nháp. " + (active.live ? "Trang đang bán thử vẫn giữ bản trước." : "Bản này chưa mở bán."),
  );
}
function dashboard() {
  scene = "stores";
  active = null;
  temp = null;
  previous = [];
  log = [];
  form = {};
  view = newView();
  const shops = profiles[owner];
  show(`<div class="row editorHead"><div><div class="overline">${owner === "anh" ? "Minh Anh" : "Hoàng Nam"} · ${shops.length} cửa hàng</div><h1>Cửa hàng của tôi</h1></div>${btn("new", "+ Tạo cửa hàng", "primary")}</div>
 <p class="muted">Chọn một shop để chỉnh trang, kiểm tra kho hoặc xử lý đơn. Đổi chủ shop mẫu ở đầu trang để thử một tài khoản khác.</p>
 <div class="cards shops">${shops
   .map((a, n) => {
     const s = sectors[a.index];
     return `<article class="panel"><div class="drawing tone${a.index}">${illustration(...s.products[a.draft.lead].slice(1, 3))}</div><div class="pad stack">
 <span class="tag">${a.live ? "Đang bán thử" : "Bản nháp"}</span><h2>${safe(a.name)}</h2><small>${s.name} · /s/${safe(a.slug)}</small>
 <div class="row"><strong>${a.orders.length} đơn</strong><small>${a.stock.flat().reduce((x, y) => x + y, 0)} sản phẩm trong kho</small></div>
 <div class="actions">${btn("manage", "Quản lý", "primary", n)}${a.live ? btn("buyer", "Vào shop", "outline", n) : btn("resume", "Sửa nháp", "outline", n)}</div>
 </div></article>`;
   })
   .join("")}</div>`);
}
function manage(note = "") {
  if (!owned()) return dashboard();
  scene = "manage";
  const s = sectors[active.index];
  const paid = active.orders
    .filter((o) => o.status === "completed")
    .reduce((sum, o) => sum + o.total, 0);
  show(`<div class="row editorHead"><div><div class="overline">${s.name} · ${active.live ? "Đang bán thử" : "Chưa mở bán"}</div><h1>${safe(active.name)}</h1><small>/s/${safe(active.slug)}</small></div>
 <div class="actions">${btn("resume", "Sửa bản nháp")}${active.live ? btn("buyer", "Mua thử&ensp;↗") : ""}${btn("publish", active.live ? "Dùng bản nháp mới" : "Mở bán thử", "primary")}</div></div>
 ${note ? `<div class="success" role="status">${safe(note)}</div>` : ""}
 <div class="metrics panel pad"><div><span>Đơn thử</span><b>${active.orders.length}</b></div><div><span>Doanh thu đã giao</span><b>${money(paid)}</b></div><div><span>Tồn khả dụng</span><b>${active.stock.flat().reduce((a, b) => a + b, 0)}</b></div></div>
 <div class="management">
 <section class="panel pad stack"><h2>Đơn hàng</h2>${
   active.orders
     .map(
       (
         o,
         i,
       ) => `<article class="entry"><div class="row"><b>#${active.orders.length - i} · ${money(o.total)}</b><small>${o.status === "completed" ? "Đã giao" : o.status === "cancelled" ? "Đã hủy và hoàn thử" : "Chờ bàn giao"}</small></div><p>${o.lines.map(([n, k]) => s.products[n][0] + " · " + s.products[n][5][k]).join(", ")}</p>
 ${o.status === "paid" ? `<div class="actions">${btn("deliver", "Bàn giao", "outline", i)}${btn("cancelOrder", "Hủy đơn", "plain", i)}</div>` : ""}</article>`,
     )
     .join("") || "<p>Chưa có đơn. Mở bán thử rồi chọn Mua thử để đặt đơn mẫu cho shop này.</p>"
 }</section>
 <section class="panel pad stack"><h2>Sản phẩm và kho</h2><small>Dữ liệu mẫu của riêng shop này. Bấm một sản phẩm để chỉnh số lượng.</small>
 ${s.products.map((p, n) => `<button class="stock entry" data-id="${n}" data-do="stock">${illustration(p[1], p[2])}<div><b>${p[0]}</b><p>${money(p[3])}</p></div><span>Còn ${active.stock[n].reduce((a, b) => a + b, 0)}&ensp;↗</span></button>`).join("")}</section></div>
 <p class="muted">Mọi thao tác nằm trong bản demo trên trình duyệt. Đơn và doanh thu đều là số liệu thử.</p>`);
}
function buyer() {
  if (!owned() || !active.live) return dashboard();
  scene = "buyer";
  view = newView();
  view.item = active.live.lead;
  show(
    `<div class="row editorHead"><div><div class="overline">Trải nghiệm người mua</div><h1>${safe(active.name)}</h1></div>${btn("manage", "←&ensp;Về quản lý")}</div><section id="screen" class="stage panel"></section>`,
  );
  screen();
}
function cart(note = "") {
  const s = sectors[active.index];
  const lines = active.cart;
  const total = lines.reduce((sum, [n, k]) => sum + s.products[n][3] + k * s.products[n][7], 0);
  modal(
    "Giỏ hàng · " + safe(active.name),
    `<div class="stack">${note ? `<p>${note}</p>` : ""}
 ${lines.map(([n, k], j) => `<div class="row entry"><div>${s.products[n][0]} · ${s.products[n][5][k]}<br><b>${money(s.products[n][3] + s.products[n][7] * k)}</b></div>${btn("remove", "Xóa", "plain", j)}</div>`).join("") || "Giỏ hàng đang trống."}
 ${lines.length ? `<div class="row"><b>Tổng cộng</b><strong>${money(total)}</strong></div><p>Nhận tại cửa hàng · Thanh toán VNPay mô phỏng. Không cần nhập thông tin ngân hàng.</p>${btn("checkout", "Thanh toán thử " + money(total), "primary")}` : ""}
 ${btn("close", "Tiếp tục xem hàng")}</div>`,
  );
}
function place() {
  if (!active.cart.length) return;
  const s = sectors[active.index],
    stock = clone(active.stock);
  let total = 0;
  for (const [n, k] of active.cart) {
    if (--stock[n][k] < 0) return cart("Vượt số lượng có sẵn. Hãy xóa bớt sản phẩm.");
    const p = s.products[n];
    total += p[3] + k * p[7];
  }
  active.stock = stock;
  active.orders.unshift({ lines: active.cart, total, status: "paid" });
  active.cart = [];
  if (!persist()) return;
  screen();
  modal(
    "Đã tạo đơn thử",
    `<p>Đơn #${active.orders.length} của ${safe(active.name)} đang chờ bàn giao. Không có khoản tiền thật nào được thu.</p>${btn("manage", "Quản lý đơn hàng", "primary")}`,
  );
}
function route() {
  const hash = location.hash.slice(1);
  if (hash === "stores") return dashboard();
  if (hash === "manual") return intake("", true);
  begin(sectors.findIndex((s) => s.key === hash));
}
function navigate(hash) {
  if (location.hash === "#" + hash) route();
  else location.hash = hash;
}
window.addEventListener("hashchange", () => {
  closeDialog();
  route();
});
$("owner").addEventListener("change", (e) => {
  closeDialog();
  owner = e.target.value;
  load(owner);
  dashboard();
  history.replaceState(null, "", "#stores");
});
document.addEventListener("input", (e) => {
  if (e.target.id === "brand") $("slug").value = slugify(e.target.value);
  if (e.target.id === "brief")
    document.querySelectorAll(".sample").forEach((b) => b.setAttribute("aria-pressed", "false"));
});
document.addEventListener("change", (e) => {
  if (e.target.id === "layout")
    change({ layout: Number(e.target.value) }, "Đổi bố cục", "Đã thay đổi cách trưng bày sản phẩm.");
  if (e.target.id === "sector" && !$("brand").value && e.target.value !== "") {
    $("brand").value = sectors[Number(e.target.value)].brand;
    $("slug").value = slugify($("brand").value);
  }
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  if (e.target.id === "description") {
    const t = $("brief").value.trim();
    if (t) return intake(t, false);
    $("brief").focus();
    return;
  }
  if (e.target.id === "identity") {
    const name = $("brand").value.trim(),
      slug = slugify($("slug").value);
    if (name.length < 2 || slug.length < 3 || ["admin", "api", "platform", "support"].includes(slug)) {
      $("error").textContent = "Tên cần ít nhất 2 ký tự. Địa chỉ cần từ 3 đến 48 ký tự hợp lệ.";
      return;
    }
    if (
      Object.values(profiles)
        .flat()
        .some((s) => s.slug === slug)
    ) {
      $("error").textContent = "Địa chỉ này đã được dùng. Hãy chọn địa chỉ khác.";
      return;
    }
    form = { ...form, index: Number($("sector").value), name, slug };
    options();
  }
  if (e.target.id === "editForm" && $("edit").value.trim()) revise($("edit").value.trim());
  if (e.target.id === "stockForm" && owned() && scene === "manage") {
    const n = Number(e.target.dataset.id);
    active.stock[n] = Array.from(e.target.querySelectorAll("input"), (field) => Number(field.value));
    if (!persist()) return;
    closeDialog();
    manage("Đã cập nhật tồn kho của " + active.name + ".");
  }
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  if (!b || b.disabled) return;
  const act = b.dataset.do,
    id = b.dataset.id,
    n = Number(id);
  const inModal = b.closest("dialog");
  if (act === "close") return closeDialog();
  if (act === "stores") {
    navigate("stores");
    return;
  }
  if (act === "new") {
    navigate("create");
    return;
  }
  if (act === "manual") return intake($("brief").value, true);
  if (act === "sample") {
    begin(n);
    $("brief").focus({ preventScroll: true });
    $("description").scrollIntoView({ block: "center" });
    return;
  }
  if (act === "back") return begin(-1, form.brief);
  if (act === "basics") {
    closeDialog();
    return confirmBasics();
  }
  if (act === "choose" || act === "auto")
    return startEditor(act === "auto" ? defaultLayout(form.index, form.brief).layout : n);
  if (scene === "stores" && ["buyer", "resume", "manage"].includes(act)) active = profiles[owner][n];
  if (!active || (!owned() && scene !== "editor")) return;
  if (act === "resume") {
    temp = clone(active.draft);
    log = [[true, "Đang chỉnh bản nháp của " + active.name + ". Bạn muốn thay đổi gì?"]];
    previous = [];
    view = newView();
    view.item = temp.lead;
    scene = "editor";
    editor();
    return;
  }
  if (act === "manage") {
    closeDialog();
    manage();
    return;
  }
  if (act === "buyer") return buyer();
  if (act === "save") return saveDraft();
  if (act === "publish") {
    modal(
      "Mở bán thử · " + safe(active.name),
      `<p>Áp dụng bản nháp cho /s/${safe(active.slug)} trên trình duyệt này. Shop dùng sản phẩm mẫu, không công khai lên Internet.</p>${btn("approve", "Xác nhận mở bán thử", "primary")}`,
    );
    return;
  }
  if (act === "approve" && inModal && owned()) {
    active.live = clone(active.draft);
    if (!persist()) return;
    closeDialog();
    buyer();
    return;
  }
  if (act === "stock" && owned()) {
    const p = sectors[active.index].products[n];
    modal(
      p[0],
      `<form class="stack" id="stockForm" data-id="${n}">${p[5].map((name, k) => `<label>${p[4]} · ${name}<input type="number" min="0" max="9999" step="1" value="${active.stock[n][k]}" required></label>`).join("")}<button class="btn primary">Lưu số lượng</button></form>`,
    );
    return;
  }
  if (act === "cancelOrder" || act === "deliver") {
    const o = active.orders[n];
    if (!o || o.status !== "paid") return;
    if (act === "cancelOrder") {
      o.status = "cancelled";
      for (const [i, k] of o.lines) active.stock[i][k]++;
    } else o.status = "completed";
    if (persist()) manage("Đã cập nhật đơn mẫu.");
    return;
  }
  if (act === "undo" && previous.length) {
    const prev = previous.pop();
    temp = prev.temp;
    view = prev.view;
    log.push([true, "Đã quay lại bản trước."]);
    editor(false);
    return;
  }
  if (act === "tone") {
    change({ tone: id }, "Đổi màu", "Đã dùng màu " + themes[id][0] + ".");
    return;
  }
  if (act === "suggest") {
    revise(b.textContent);
    return;
  }
  if (scene === "buyer" && owned()) {
    if (act === "cart") return cart();
    if (act === "remove") {
      active.cart.splice(n, 1);
      if (persist()) {
        screen();
        cart();
      }
      return;
    }
    if (act === "add") {
      const taken = active.cart.filter(([i, k]) => i === view.item && k === view.choice).length;
      if (taken >= active.stock[view.item][view.choice]) return cart("Đã đạt số lượng tối đa.");
      active.cart.push([view.item, view.choice]);
      if (persist()) {
        screen();
        cart("Đã thêm vào giỏ của " + safe(active.name) + ".");
      }
      return;
    }
    if (act === "checkout") return place();
  }
  if (act === "device") view.phone = Boolean(n);
  if (act === "page") {
    view.page = n;
    view.filter = -1;
  }
  if (act === "item") {
    view.item = n;
    view.page = 2;
    view.choice = 0;
  }
  if (act === "variant") view.choice = n;
  if (act === "filter") view.filter = n;
  screen();
  const target =
    act === "item"
      ? '[data-do="page"][data-id="2"]'
      : '#screen [data-do="' + act + '"][data-id="' + id + '"]';
  document.querySelector(target)?.focus({ preventScroll: true });
  if (act === "item") $("screen").scrollIntoView({ block: "nearest" });
});
$("modal").addEventListener("close", () => {
  const target =
    opener && opener !== document.body && opener !== document.documentElement && opener.isConnected
      ? opener
      : root;
  opener = null;
  target.focus({ preventScroll: true });
});
route();
