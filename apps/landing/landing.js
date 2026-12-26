"use strict";

(() => {
  const byId = (id) => document.getElementById(id);
  const element = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const cards = [...byId("shops").querySelectorAll("a[data-sector]")];
  const labels = { fashion: "Thời trang", electronics: "Điện tử", furniture: "Nội thất", general: "Tổng hợp" };
  const studioLink = (sector) => "studio.html#" + sector.key;
  const featured = (sector) => sector.products.find((p) => p[1] === sector.feature) ?? sector.products[0];

  function draw(node, product) {
    // Only the fixed, local SVG templates receive catalog art keys and colors.
    node.innerHTML = illustration(product[1], product[2]);
  }

  // The HTML keeps the shop links usable before the catalog loads.
  for (const card of cards) {
    const sector = sectors.find((s) => s.key === card.dataset.sector);
    card.href = studioLink(sector);
    card.querySelector("h3").textContent = sector.brand;
    card.querySelector(".card-copy > span").textContent = sector.name;
    const art = card.querySelector(".art");
    if (sector.feature === "mix") art.innerHTML = illustration("mix");
    else draw(art, sector.products[0]);
  }

  function controls(group, items, select) {
    const buttons = items.map(({ key, label }) => {
      const button = element("button", label);
      button.type = "button";
      button.dataset.sector = key;
      button.addEventListener("click", () => activate(button));
      group.append(button);
      return button;
    });
    function activate(button) {
      for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
      select(button.dataset.sector);
    }
    activate(buttons[0]);
    group.hidden = false;
  }

  function preview(key) {
    const sector = sectors.find((s) => s.key === key);
    const product = featured(sector);
    byId("preview").dataset.sector = key;
    byId("brand").textContent = sector.brand;
    byId("category").textContent = sector.name;
    byId("tag").textContent = sector.tag;
    byId("headline").textContent = sector.heading;
    byId("name").textContent = product[0];
    byId("from").textContent = product[7] ? "Từ " : "";
    byId("price").textContent = money(product[3]);
    draw(byId("picture"), product);
    byId("preview-link").href = studioLink(sector);
    byId("preview-status").textContent = [sector.brand, sector.heading, product[0], money(product[3])].join(". ");
  }

  function productCard(sector, product) {
    const card = document.createElement("article");
    card.dataset.sector = sector.key;
    const art = document.createElement("div");
    art.className = "product-art";
    draw(art, product);
    const price = element("strong", money(product[3]));
    const choice = element("p", product[4] + " · " + product[5].join(" / "));
    card.append(art, element("small", sector.brand), element("h3", product[0]), choice);
    const amount = element("div", product[7] ? "Từ " : "");
    amount.className = "amount";
    amount.append(price);
    card.append(amount);
    return card;
  }

  function filter(key) {
    const all = key === "all";
    const matches = sectors.filter((s) => all || s.key === key);
    for (const card of cards) card.hidden = !all && card.dataset.sector !== key;
    const products = matches.flatMap((sector) => {
      const selection = all ? [featured(sector)] : sector.products;
      return selection.map((product) => productCard(sector, product));
    });
    byId("products").replaceChildren(...products);
    byId("product-note").textContent = all
      ? "Mỗi shop một món. Chọn một ngành để xem các sản phẩm khác trong shop."
      : "Các mặt hàng trong shop " + matches[0].brand + ".";
    byId("results").textContent = (all ? "Tất cả ngành" : labels[key]) + " · " +
      matches.length + " shop, " + products.length + " sản phẩm mẫu.";
  }

  const industries = sectors.map(({ key }) => ({ key, label: labels[key] }));
  controls(document.querySelector(".switch"), industries, preview);
  controls(byId("filters"), [{ key: "all", label: "Tất cả" }, ...industries], filter);
  byId("preview").hidden = false;
  byId("choose-industry").hidden = false;
})();
