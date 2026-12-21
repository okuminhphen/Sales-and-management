"use strict";
const themes = {
  kem: ["Kem", "#f1eade", "#55442c"],
  hong: ["Hồng đất", "#f4e1de", "#793542"],
  xanh: ["Xanh biển", "#dfedf8", "#164981"],
  la: ["Xanh lá", "#e0e9dd", "#305d43"],
  den: ["Đen", "#2a2929", "#1c1917"],
  trang: ["Trắng", "#ffffff", "#282523"],
  tim: ["Tím", "#ede8f9", "#513a7e"],
  cam: ["Cam", "#fee8d1", "#9b4517"],
  do: ["Đỏ", "#f8dcd9", "#9c2923"],
  nau: ["Nâu", "#e9d5c3", "#67452d"],
  vang: ["Vàng", "#fbf0be", "#77500b"],
};
const sectors = [
  {
    key: "fashion",
    name: "Thời trang & phụ kiện",
    brand: "Mây",
    tone: "hong",
    sample:
      "Mình bán áo linen và túi xách, shop tên Mây. Mình muốn nền hồng đất và ảnh lớn cho bộ sưu tập mới.",
    heading: "Nhẹ như một ngày hè",
    tag: "Bộ sưu tập mới",
    feature: "bag",
    ideas: [
      ["Bộ sưu tập", "Ảnh lớn dẫn vào bộ sưu tập, hợp với shop có hình sản phẩm đẹp."],
      ["Chọn theo loại", "Đưa quần áo và phụ kiện lên đầu để khách tìm nhanh."],
      ["Hàng mới về", "Khách xem giá và mẫu mới ngay khi vào trang."],
    ],
    products: [
      [
        "Áo linen kem",
        "shirt",
        "#f5e2c9",
        490000,
        "Cỡ áo",
        ["S", "M", "L"],
        "Vòng ngực áo S / M / L tương ứng 88 / 92 / 96 cm",
        0,
      ],
      ["Túi da Hạ", "bag", "#bd793b", 890000, "Màu", ["Nâu", "Đen"], "Túi đeo vai · 24 × 16 cm", 0],
      ["Sơ mi hồng", "shirt", "#e29b9f", 525000, "Cỡ áo", ["S", "M", "L"], "Dáng suông · Vải cotton", 0],
      ["Túi mini Mơ", "bag", "#d6a499", 680000, "Màu", ["Hồng", "Đen"], "Túi cầm tay · 18 × 13 cm", 0],
    ],
  },
  {
    key: "electronics",
    name: "Điện tử",
    brand: "VOLT",
    tone: "xanh",
    sample:
      "Tôi bán điện thoại và đồng hồ thông minh, shop tên VOLT. Hãy giúp tôi làm nổi bật cấu hình và bảo hành.",
    heading: "Công nghệ trong tầm tay",
    tag: "Thiết bị nổi bật",
    feature: "watch",
    ideas: [
      ["Thiết bị chủ lực", "Giới thiệu nổi bật một thiết bị với nút xem cấu hình."],
      ["Theo thiết bị", "Tách điện thoại và đồng hồ để khách xem thông số đúng loại."],
      ["Thông số & giá", "Hiện cấu hình và giá của từng máy để khách so sánh nhanh."],
    ],
    products: [
      [
        "Volt One",
        "phone",
        "#96acbd",
        8490000,
        "Dung lượng",
        ["128 GB", "256 GB"],
        "RAM 8 GB · Bảo hành 12 tháng",
        1000000,
      ],
      [
        "Volt Watch",
        "watch",
        "#799299",
        2490000,
        "Mặt đồng hồ",
        ["40 mm", "44 mm"],
        "Chống nước · Bảo hành 12 tháng",
        400000,
      ],
      [
        "Aero X",
        "phone",
        "#c1b3de",
        7490000,
        "Dung lượng",
        ["128 GB", "256 GB"],
        "RAM 6 GB · Bảo hành 18 tháng",
        800000,
      ],
      [
        "Aero Fit",
        "watch",
        "#c28785",
        1790000,
        "Mặt đồng hồ",
        ["38 mm", "42 mm"],
        "Dây silicone · Bảo hành 6 tháng",
        300000,
      ],
    ],
  },
  {
    key: "furniture",
    name: "Nội thất",
    brand: "Nếp",
    tone: "kem",
    sample:
      "Mở shop nội thất tên Nếp, bán sofa và bàn trà cho căn hộ nhỏ. Tôi thích màu kem, muốn khách tìm theo kích thước.",
    heading: "Một góc để trở về",
    tag: "Góc phòng khách",
    feature: "sofa",
    ideas: [
      ["Không gian sống", "Dùng ảnh ngang lớn để kể câu chuyện về căn phòng."],
      ["Vừa căn hộ", "Lọc theo chiều rộng trước, phù hợp với nhà nhỏ."],
      ["Sản phẩm có sẵn", "Hiện hàng còn trong kho trước, kèm giá và số đo."],
    ],
    products: [
      [
        "Sofa An",
        "sofa",
        "#95996c",
        6490000,
        "Chân ghế",
        ["Sồi", "Đen"],
        "180 × 85 × 78 cm · Vải bố",
        0,
        180,
      ],
      [
        "Bàn trà Tròn",
        "table",
        "#af7645",
        2190000,
        "Gỗ",
        ["Sồi", "Óc chó"],
        "90 × 60 × 42 cm",
        300000,
        90,
      ],
      [
        "Sofa Mộc",
        "sofa",
        "#c49675",
        5900000,
        "Chân ghế",
        ["Sồi", "Đen"],
        "155 × 82 × 75 cm · Vải dệt",
        0,
        155,
      ],
      [
        "Bàn trà Nâu",
        "table",
        "#78452c",
        3690000,
        "Gỗ",
        ["Sồi", "Óc chó"],
        "120 × 70 × 40 cm",
        400000,
        120,
      ],
    ],
  },
  {
    key: "general",
    name: "Cửa hàng tổng hợp",
    brand: "Góc Phố",
    tone: "la",
    sample:
      "Tôi muốn mở cửa hàng tổng hợp tên Góc Phố. Bán giày dép, áo, điện thoại và cà phê cùng một shop, chia theo danh mục.",
    heading: "Đủ món cho một ngày",
    tag: "Gợi ý hôm nay",
    feature: "mix",
    ideas: [
      ["Món nổi bật", "Giới thiệu một mặt hàng chủ lực, bên dưới là các nhóm khác."],
      ["Theo danh mục", "Giúp khách đi thẳng đến giày dép, quần áo, điện tử hoặc tạp hóa."],
      ["Xem nhanh giá", "Hiện giá và thông tin của nhiều nhóm hàng cùng lúc."],
    ],
    products: [
      [
        "Giày phố",
        "shoe",
        "#e7b987",
        650000,
        "Cỡ giày",
        ["38", "39", "40", "41"],
        "Đế cao su · Bảng cỡ EU",
        0,
      ],
      [
        "Áo linen kem",
        "shirt",
        "#f5e2c9",
        490000,
        "Cỡ áo",
        ["S", "M", "L"],
        "Vòng ngực áo S / M / L tương ứng 88 / 92 / 96 cm",
        0,
      ],
      [
        "Volt One",
        "phone",
        "#96acbd",
        8490000,
        "Dung lượng",
        ["128 GB", "256 GB"],
        "RAM 8 GB · Bảo hành 12 tháng",
        1000000,
      ],
      [
        "Cà phê rang",
        "groceries",
        "#bb8844",
        98000,
        "Khối lượng",
        ["250 g", "500 g"],
        "Cà phê nguyên hạt · Đóng gói theo túi",
        82000,
      ],
      [
        "Volt Watch",
        "watch",
        "#799299",
        2490000,
        "Mặt đồng hồ",
        ["40 mm", "44 mm"],
        "Dây silicone · Bảo hành 12 tháng",
        400000,
      ],
      [
        "Bàn trà Tròn",
        "table",
        "#af7645",
        2190000,
        "Gỗ",
        ["Sồi", "Óc chó"],
        "90 × 60 × 42 cm",
        300000,
        90,
      ],
    ],
  },
];
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d");
function suggestIndustry(text) {
  const words = fold(text);
  if (
    /\b(tap hoa|tong hop|da nganh|nhieu nganh|du thu|sieu thi|bach hoa|da mat hang|nhieu loai hang|sieu thi mini|cua hang tien loi|ban lung tung)\b/.test(
      words,
    )
  )
    return 3;
  const groups = [
    /\b(thoi trang|quan ao|ao|vay|giay|tui|phu kien|day lung|trang suc|fashion|mu non|linen|somi|quan jean)\b/,
    /\b(dien tu|dong ho|smartwatch|dien thoai|iphone|smartphone|may tinh|laptop|tai nghe|cong nghe|samsung)\b/,
    /\b(noi that|sofa|ban tra|ghe|giuong|tu go|can ho|ban an|ban ghe|phong khach)\b/,
  ];
  const matches = groups.map((p, i) => (p.test(words) ? i : -1)).filter((n) => n >= 0);
  if (
    matches.length > 1 &&
    matches.includes(1) &&
    /dong ho|dien thoai/.test(words) &&
    !matches.includes(2) &&
    !/(quan ao|tui xach|vay|so mi|giay|\bao\b|thoi trang)/.test(words)
  )
    return 1;
  return matches.length > 1 ? 3 : (matches[0] ?? -1);
}
function toneOf(text) {
  const t = fold(text).replace(
    /giu (nguyen )?(mau |nen |mau nen )?(xanh la|xanh duong|xanh|den|trang|kem|hong|tim|do|nau|cam|vang)\b/g,
    "",
  );
  if (/\bxanh (la|reu|luc)\b/.test(t)) return "la";
  const color = t.match(
    /\b(?:mau|tone|tong|nen|tông|thich|phong cach|sang)\s+(?:mau )?(kem|hong|xanh|den|trang|tim|cam|do|nau|vang)\b/,
  );
  if (color) return color[1];
  return (
    t.match(/^(kem|hong|xanh|den|trang|tim|cam|do|nau|vang)\b/)?.[1] ||
    (/\bxanh\b/.test(t) ? "xanh" : /\bhong dat\b/.test(t) ? "hong" : null)
  );
}
function layoutFor(text) {
  const t = fold(text);
  if (/anh lon|bo suu tap|banner|anh ngang|hinh lon|anh to|thuong hieu|phuong an 1/.test(t)) return 0;
  if (
    /bo loc|loc theo|kich thuoc|dien tich|can ho nho|theo loai|phan loai|danh muc|theo thiet bi|phuong an 2/.test(
      t,
    )
  )
    return 1;
  if (/danh sach|luoi|hang moi|co san|gia (truoc|len)|so sanh|cau hinh|phuong an 3/.test(t)) return 2;
  return null;
}
function firstProduct(text, index) {
  if (index === 3) return 0;
  const t = fold(text);
  return [/tui|phu kien/, /dong ho|smartwatch/, /ban tra/][index].test(t) &&
    ![/\bao\b|vay/, /dien thoai|iphone/, /sofa/][index].test(t)
    ? 1
    : 0;
}
const slugify = (name) =>
  fold(name)
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 48)
    .replace(/^-+|-+$/g, "");
const money = (n) => n.toLocaleString("vi-VN") + " ₫";
const clone = (v) => JSON.parse(JSON.stringify(v));
const safe = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
function defaultLayout(index, brief) {
  const s = sectors[index];
  return {
    tone: toneOf(brief) || s.tone,
    layout: layoutFor(brief) ?? [0, 2, 1, 1][index],
    headline: s.heading,
    lead: firstProduct(brief, index),
    facts: false,
  };
}
function shopRecord(name, slug, index, draft) {
  return {
    name,
    slug,
    index,
    draft,
    live: null,
    cart: [],
    orders: [],
    stock: sectors[index].products.map((p) => p[5].map((_, k) => (k === 2 ? 0 : 5 - k))),
  };
}
