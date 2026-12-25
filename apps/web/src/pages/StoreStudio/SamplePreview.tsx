import { useState } from "react";
import type { DesignChoice, StoreDraft } from "../../services/storeStudio";
import { solutionOf, type Solution } from "./designGuide";
import bag from "./samples/bag.svg";
import groceries from "./samples/groceries.svg";
import phone from "./samples/phone.svg";
import shirt from "./samples/shirt.svg";
import shoe from "./samples/shoe.svg";
import sofa from "./samples/sofa.svg";
import table from "./samples/table.svg";
import watch from "./samples/watch.svg";

type Example = { title: string; image: string; detail: string; category: number };
const fashion = [
  { title: "Áo sơ mi linen", image: shirt, detail: "Linen · Cỡ S, M, L", category: 0 },
  { title: "Túi da mini", image: bag, detail: "Da · 21 × 16 cm", category: 1 },
  { title: "Giày dạo phố", image: shoe, detail: "Vải · Cỡ 36–40", category: 2 },
];
const tech = [
  { title: "Điện thoại Nova", image: phone, detail: "6,1 inch · 128 GB", category: 0 },
  { title: "Đồng hồ Motion", image: watch, detail: "40 mm · Dây silicone", category: 1 },
];
const home = [
  { title: "Sofa hai chỗ", image: sofa, detail: "160 × 82 × 75 cm · Vải dệt", category: 0 },
  { title: "Bàn trà tròn", image: table, detail: "Ø 70 cm · Gỗ sồi", category: 1 },
];

// The sample groups match the v1 industry manifests. No catalog, price or inventory lookup.
const samples: Record<Solution, Example[]> = {
  fashion, furniture: home, electronics: tech,
  general: [
    { ...fashion[2], category: 0 }, { ...fashion[0], category: 1 }, { ...tech[0], category: 2 },
    { title: "Cà phê rang", image: groceries, detail: "Hạt nguyên · 250 g", category: 3 },
    { ...home[0], category: 4 }, { ...tech[1], category: 2 },
  ],
};

export function SamplePreview({ draft, config }: { draft: StoreDraft; config: DesignChoice }) {
  const [compact, setCompact] = useState(false);
  const [page, setPage] = useState<"home" | "products" | "product">("home");
  const [group, setGroup] = useState<number>();
  const products = samples[solutionOf(draft.industryCode)];
  const [selected, setSelected] = useState(products[0]);
  function openGroup(category?: number) {
    setGroup(category);
    setPage("products");
  }
  const productTiles = (list: Example[]) => <div className="studio-sample__tiles">
    {list.map((sample) => <button type="button" key={sample.title} onClick={() => {
      setSelected(sample);
      setPage("product");
    }}>
      <img src={sample.image} alt="" />
      <span>{sample.title}<small>{sample.detail}</small></span>
    </button>)}
  </div>;
  return <section className="studio-sample" id="studio-sample" data-palette={config.palette}
    data-layout={config.layout} aria-label="Xem trước cửa hàng">
    <div className="studio-sample__bar">
      <span>Xem trước</span>
      <button type="button" aria-pressed={compact} onClick={() => setCompact(!compact)}>Khổ điện thoại</button>
    </div>
    <div className="studio-sample__frame" data-compact={compact}>
      <div className="studio-sample__store">
        <strong>{draft.name}</strong>
        <nav aria-label="Duyệt cửa hàng mẫu">
          <button type="button" aria-pressed={page === "home"} onClick={() => { setPage("home"); setGroup(undefined); }}>Trang chủ</button>
          <button type="button" aria-pressed={page === "products"} onClick={() => openGroup()}>Sản phẩm</button>
        </nav>
      </div>
      {page === "home" && <>
        <div className="studio-sample__headline">
          <h2>{config.headline}</h2>
          {config.layout === "hero" && <img src={products[0].image} alt="" />}
        </div>
        {config.layout === "categories" ? <div className="studio-sample__groups">
          {draft.categories.map((label, index) => <button key={label} type="button" onClick={() => openGroup(index)}>
            <img src={products.find((item) => item.category === index)?.image} alt="" />
            {label}
          </button>)}
        </div> : productTiles(config.layout === "hero" ? products.slice(0, 2) : products)}
      </>}
      {page === "products" && <>
        <h2>{group === undefined ? "Tất cả sản phẩm" : draft.categories[group]}</h2>
        {group !== undefined && <button type="button" onClick={() => openGroup()}>Xem tất cả</button>}
        {productTiles(group === undefined ? products : products.filter((item) => item.category === group))}
      </>}
      {page === "product" && <div className="studio-sample__item">
        <button type="button" onClick={() => openGroup(group)}>← Về danh sách</button>
        <h2>{selected.title}</h2>
        {config.layout === "list" && <p>{selected.detail}</p>}
        <img src={selected.image} alt={selected.title} />
        {config.layout !== "list" && <p>{selected.detail}</p>}
        <button type="button" disabled>Chưa mở bán</button>
      </div>}
    </div>
    <p>Sản phẩm và thông số minh họa · Không thể đặt hàng</p>
    <a className="studio-jump" href="#studio-adjust">↑ Trở lại chỉnh sửa</a>
  </section>;
}
