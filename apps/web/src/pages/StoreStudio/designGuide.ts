import type { DraftConfig, StoreDraft } from "../../services/storeStudio";

export type Solution = "fashion" | "electronics" | "furniture" | "general";
type Layout = DraftConfig["layout"];
type Palette = DraftConfig["palette"];
export type Preferences = { layout?: Layout; palette?: Palette };
export type Direction = { title: string; reason: string; config: DraftConfig };

export const examples: Record<Solution, string> = {
  fashion: "Shop Mây, bán áo và túi xách, muốn ảnh lớn, màu hồng đất.",
  furniture: "Shop Nếp, bán sofa và bàn gỗ cho căn hộ nhỏ, tông kem.",
  electronics: "Shop Volt, bán điện thoại và đồng hồ, cần xem nhanh thông số.",
  general: "Shop Góc Phố, bán giày, áo, điện thoại và cà phê, màu xanh lá.",
};

const normalize = (text: string) => text.slice(0, 2000).toLowerCase().normalize("NFD")
  .replace(/\p{M}/gu, "").replaceAll("đ", "d").replace(/[^a-z0-9]+/g, " ").trim();

const items: Record<Solution, RegExp> = {
  fashion: /\b(thoi trang|phu kien thoi trang|ao|quan|giay|dep|vay|dam|tui xach|balo|sneaker|trang suc|khuyen tai|day chuyen|lookbook)\b/,
  electronics: /\b(dien tu|dien thoai|dong ho|smartwatch|smartphone|iphone|android|phu kien cong nghe|tai nghe|laptop|may tinh|may anh|cong nghe|pin du phong)\b/,
  furniture: /\b(noi that|sofa|ghe|ban go|ban tra|ban an|ban lam viec|tu quan ao|giuong|ke sach|den ban|salon go)\b/,
  general: /\b(tap hoa|bach hoa|du thu|du loai|nhieu nganh|tong hop|da nganh|ca phe|do kho|thuc pham|banh keo|hang tieu dung|sieu thi|do gia dung)\b/,
};

export function intake(text: string) {
  const match = text.trim().match(/(?:^|\s)(?:tên(?: là)?|shop(?: tên là)?|cửa hàng(?: tên là)?|mở)\s+["“]?([^",.“”!?;\n]{2,60})/iu);
  const candidate = match?.[1]?.split(/\s+(?:chuyên|bán|với|cho|mình|muốn|kinh doanh|cần)\s+/iu)[0].trim();
  const name = candidate && !/^(?:bán|cửa hàng|shop|chuyên|kinh doanh|cần|một|của|thời trang|nội thất|điện tử|tạp hóa|mình|tôi)(\s|$)/iu.test(candidate)
    && /^[\p{L}\d &'-]{2,60}$/u.test(candidate) ? candidate : undefined;
  // Fold accents only after removing ambiguous Vietnamese words (bàn/bán, tủ quần áo/quần áo).
  const normalized = normalize(text.replace(/tủ quần áo|tu quan ao/giu, "nội thất").replace(/bàn(?=\s|$|,)/giu, "nội thất")
    .replace(/quản lý|quán|đẹp/giu, " "));
  const groups = (Object.keys(items) as Solution[]).filter((key) => items[key].test(normalized));
  const fallback = /\bphu kien\b/.test(normalized) ? "fashion" : undefined;
  const solution: Solution | undefined = groups.length > 1 ? "general" : groups[0] ?? fallback;
  return { name, solution, mixed: groups.length > 1 };
}

// Nearest example with cosine similarity over words and adjacent word pairs.
// Keep the examples small, inspectable and local. Abstain on low-confidence matches.
const examplesByLayout: Record<Layout, string[]> = {
  hero: ["ảnh lớn", "ảnh đẹp", "ảnh phòng", "hình ảnh nổi bật", "bộ sưu tập", "kể chuyện thương hiệu",
    "sản phẩm chủ lực", "lookbook", "trang bìa", "banner lớn", "một món nổi bật"],
  categories: ["theo danh mục", "nhóm hàng", "nhiều loại", "chia theo phòng", "theo hãng",
    "phân loại", "theo bộ", "nhiều mặt hàng", "tìm theo nhu cầu", "nhiều ngành"],
  list: ["danh sách", "gọn", "mua nhanh", "xem nhanh", "thông số", "kích thước", "so sánh",
    "căn hộ nhỏ", "số đo", "tìm cỡ", "ít ảnh", "không có ảnh", "chưa có ảnh", "chọn size", "cấu hình"],
};
function features(text: string) {
  const words = normalize(text).split(" ").filter(Boolean);
  return new Set([...words, ...words.slice(1).map((word, index) => words[index] + " " + word)]);
}
const index = (Object.keys(examplesByLayout) as Layout[]).flatMap((layout) =>
  examplesByLayout[layout].map((phrase) => ({ layout, terms: features(phrase) })));

function classify(text: string): Layout | undefined {
  const query = features(text);
  let best = 0;
  let result: Layout | undefined;
  for (const { layout, terms } of index) {
    const overlap = [...terms].filter((term) => query.has(term)).length;
    if (overlap < Math.min(terms.size, 3)) continue;
    const score = overlap / Math.sqrt(query.size * terms.size);
    if (score > best) { best = score; result = layout; }
  }
  return result;
}

export function preferences(text: string): Preferences {
  const q = normalize(text);
  const palette = /\b(xanh la|xanh reu|xanh luc)\b/.test(q) ? "green"
    : /\b(xanh duong|xanh bien|xanh lam)\b/.test(q) ? "blue"
    : /\bhong( dat)?\b/.test(q) ? "rose" : /\bkem\b/.test(q) ? "cream" : undefined;
  return { layout: classify(text), palette };
}

type Theme = { first: Layout } & Record<Layout, [string, string, string]>;
const themes: Record<Solution, Theme> = {
  fashion: {
    first: "hero",
    hero: ["Bộ sưu tập", "Dành phần đầu cho một bộ đồ và phong cách của shop.", "Mặc theo cách của bạn"],
    categories: ["Tủ đồ theo nhóm", "Giúp khách đi thẳng đến áo, giày hoặc túi.", "Hôm nay bạn tìm gì?"],
    list: ["Chọn theo cỡ", "Hiện cỡ và chất liệu ngay cạnh từng món.", "Tìm món vừa với bạn"],
  },
  electronics: {
    first: "list",
    hero: ["Thiết bị tiêu điểm", "Đưa một thiết bị chủ lực lên trước.", "Khám phá thiết bị nổi bật"],
    categories: ["Theo thiết bị", "Tách điện thoại và đồng hồ để tìm nhanh hơn.", "Chọn thiết bị của bạn"],
    list: ["So thông số", "Hiển thị cấu hình dưới tên máy để khách đối chiếu.", "Tìm cấu hình phù hợp"],
  },
  furniture: {
    first: "categories",
    hero: ["Góc cảm hứng", "Tạo ấn tượng bằng một món nội thất nổi bật.", "Một góc để trở về"],
    categories: ["Theo nhóm nội thất", "Dẫn khách đến từng nhóm đồ cho căn nhà.", "Chọn đồ cho từng góc nhà"],
    list: ["Vừa căn hộ", "Hiện số đo trước để dễ tìm đồ vừa không gian nhỏ.", "Vừa vặn từng mét vuông"],
  },
  general: {
    first: "categories",
    hero: ["Món nổi bật", "Dành vị trí đầu cho món muốn giới thiệu.", "Gợi ý cho hôm nay"],
    categories: ["Theo danh mục", "Tách từng nhóm để giày, áo và đồ điện tử dễ tìm.", "Bạn cần gì hôm nay?"],
    list: ["Xem nhanh", "Xếp nhiều món cùng thông tin chính trong một danh sách.", "Lướt nhanh từng món"],
  },
};

export function solutionOf(code: string): Solution {
  if (!Object.hasOwn(themes, code)) throw new Error("Unsupported Studio solution");
  return code as Solution;
}

export function directions(draft: StoreDraft, choice: Preferences) {
  const theme = themes[solutionOf(draft.industryCode)];
  const first = choice.layout ?? theme.first;
  const layouts: Layout[] = ["hero", "categories", "list"];
  return [first, ...layouts.filter((layout) => layout !== first)].map((layout): Direction => {
    const [title, reason, headline] = theme[layout];
    return { title, reason, config: { schemaVersion: 1, headline, layout, palette: choice.palette ?? draft.config.palette } };
  });
}

export function refine(config: DraftConfig, text: string): DraftConfig | undefined {
  const trimmed = text.trim();
  const heading = trimmed.match(/^(?:(?:đổi|sửa|đặt)\s+)?tiêu đề\s+(?:thành|là)\s+(.+)$/iu)?.[1]?.trim();
  if (heading !== undefined) {
    if (heading.length < 2 || heading.length > 100 || /[<>\p{Cc}]|https?:|www\./iu.test(heading)
        || /\b(bao hanh|giam gia|mien phi|con hang|cam ket|gia chi)\b/.test(normalize(heading))) return;
    return { ...config, headline: heading };
  }
  if (/đừng/iu.test(trimmed) || /\b(dang|xuat ban|gia|don hang|kho|thanh toan|khong)\b/.test(normalize(trimmed))) return;
  const { layout, palette } = preferences(trimmed);
  const next = {
    ...config,
    layout: /\bgiu (bo cuc|kieu)\b/.test(normalize(trimmed)) ? config.layout : layout ?? config.layout,
    palette: /\bgiu (mau|nen)\b/.test(normalize(trimmed)) ? config.palette : palette ?? config.palette,
  };
  if (next.palette !== config.palette || next.layout !== config.layout) return next;
}
