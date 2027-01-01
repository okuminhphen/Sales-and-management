import type { DesignChoice, StoreDraft, TodoItem } from "../../services/storeStudio";
import type { BlockOf, CardLayout, StorefrontBlock, StorefrontPage } from "../../services/storefrontPage";

/** Rules of the block editor. The server checks everything again. Contract: specs/011-storefront-contract. */
export type BlockType = StorefrontBlock["type"];
export type Path = readonly (string | number)[];
export type Problem = { path: Path; message: string };

export const blockNames: Record<BlockType, string> = {
  hero: "Phần mở đầu", search: "Ô tìm kiếm", categories: "Nhóm hàng", products: "Sản phẩm",
  finder: "Tìm nhanh", compare: "So sánh", story: "Giới thiệu", pickup: "Điểm nhận hàng",
};
export const cardLayouts: Record<CardLayout, string> = { portrait: "Ảnh đứng", square: "Ảnh vuông", wide: "Ảnh ngang", rows: "Theo hàng" };
export const detailLayouts = { galleryFirst: "Ảnh trước", specsFirst: "Thông số trước" };
export const fontPairs = { clean: "Gọn, hiện đại", book: "Mềm, như trang sách" };
export const productSources = { newest: "Hàng mới nhất", available: "Hàng đang còn", category: "Một nhóm hàng", picked: "Tự chọn từng món" };
export const revisionSources: Record<string, string> = {
  initial: "Bản đầu tiên", manual: "Bạn lưu", agent: "Trợ lý soạn", restore: "Dùng lại bản cũ", migration: "Chuyển đổi",
};
export const maxBlocks = 8;
export const maxPicked = 12;

const once = new Set<BlockType>(["hero", "search", "compare", "pickup"]);
const offered: BlockType[] = ["hero", "search", "categories", "products", "finder", "compare", "story", "pickup"];

/** Blocks that can still be added. */
export const addable = (page: StorefrontPage, { fields, kinds }: Pick<StoreDraft, "fields" | "kinds">): BlockType[] =>
  page.home.length >= maxBlocks ? [] : offered.filter((type) =>
    !(once.has(type) && page.home.some((block) => block.type === type)) && (type !== "finder" || fields.length > 0) && (type !== "compare" || kinds.length > 0));

export const newBlock = (type: BlockType, { name, industryCode, fields, kinds }: Pick<StoreDraft, "name" | "industryCode" | "fields" | "kinds">): StorefrontBlock => {
  switch (type) {
    case "hero": return { type, style: "photo", title: name };
    case "search": return { type, title: "Bạn cần tìm gì?" };
    case "categories": return { type, title: "Chọn theo nhóm", style: "tiles" };
    case "products": return { type, title: "Hàng mới", source: "newest", limit: 8 };
    case "finder": return { type, title: `Tìm theo ${fields[0].label.toLowerCase()}`, field: fields[0].code,
      // The list of a general shop has no fields until a group is chosen.
      ...(industryCode === "general" && { categoryId: "" }) };
    case "compare": return { type, title: "So sánh", productKind: kinds[0].code };
    case "story": return { type, title: "Về chúng tôi", text: "" };
    case "pickup": return { type, title: "Điểm nhận hàng" };
  }
};

/** Another source keeps the title and the number of products, and asks for what it needs. */
export const withSource = (block: BlockOf<"products">, source: keyof typeof productSources): BlockOf<"products"> => {
  const { title } = block;
  const limit = block.source === "picked" ? 8 : block.limit;
  if (source === "picked") return { type: "products", title, source, productIds: [] };
  return source === "category" ? { type: "products", title, source, categoryId: "", limit } : { type: "products", title, source, limit };
};

export const move = <T>(items: readonly T[], from: number, to: number): T[] => {
  if (to < 0 || to >= items.length) return [...items];
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/** The arrangement a person chose, in version 2. Everything a solution adds to it comes from the server. */
export const pageOfChoice = ({ arrangements }: Pick<StoreDraft, "arrangements">, { layout, headline, palette }: DesignChoice): StorefrontPage => {
  const page = arrangements[layout];
  return { ...page, palette, home: page.home.map((block) => block.type === "hero" ? { ...block, title: headline } : block) };
};

const optional = (text: string | undefined) => text?.trim() ? { text: text.trim() } : {};
/** What is sent: no spaces around the words and no empty optional text. */
export const tidy = (page: StorefrontPage): StorefrontPage => ({ ...page, home: page.home.map((block): StorefrontBlock => {
  const title = block.title.trim();
  if (block.type === "hero" && block.style === "plain") {
    const { imageAssetId: _id, imageAlt: _alt, ...bare } = block;
    block = bare;
  } else if (block.type === "hero" || block.type === "story") {
    const { imageAlt, ...other } = block;
    block = imageAlt?.trim() ? { ...other, imageAlt: imageAlt.trim() } : other;
  }
  if (block.type === "story") return { ...block, title, text: block.text.trim() };
  if (block.type !== "hero") return { ...block, title };
  const { text, action, ...rest } = block;
  return { ...rest, title, ...optional(text), ...(action && { action: { ...action, label: action.label.trim() } }) };
}) });

const wording = (text: string, min: number, max: number): string | null => {
  const { length } = text.trim();
  if (length < min) return length === 0 ? "Hãy điền nội dung." : `Cần ít nhất ${min} ký tự.`;
  if (length > max) return `Tối đa ${max} ký tự.`;
  return /[<>]/.test(text) ? "Không dùng dấu < hoặc >." : null;
};

/** Everything that keeps a page from being saved, block by block. */
export const problemsOf = (page: StorefrontPage): Problem[] => page.home.flatMap((block, index): Problem[] => {
  const at = (message: string | null, ...path: Path): Problem[] => message ? [{ path: ["home", index, ...path], message }] : [];
  const title = at(wording(block.title, 2, 100), "title");
  if ("imageAlt" in block && block.imageAlt?.trim() && !(block.type === "hero" && block.style === "plain")) title.push(...at(wording(block.imageAlt, 1, 255), "imageAlt"));
  switch (block.type) {
    case "hero": return [...title, ...(block.text?.trim() ? at(wording(block.text, 2, 200), "text") : []), ...(block.action ? [
      ...at(wording(block.action.label, 2, 40), "action", "label"),
      ...(block.action.to === "category" && !block.action.categoryId ? at("Hãy chọn một nhóm hàng.", "action", "categoryId") : []),
      ...(block.action.to === "product" && !block.action.productId ? at("Hãy chọn một sản phẩm.", "action", "productId") : []),
    ] : [])];
    case "products":
      if (block.source === "category" && !block.categoryId) return [...title, ...at("Hãy chọn một nhóm hàng.", "categoryId")];
      return block.source === "picked" && block.productIds.length === 0 ? [...title, ...at("Hãy chọn ít nhất một sản phẩm.", "productIds")] : title;
    case "finder": return [...title, ...(block.categoryId === "" ? at("Hãy chọn một nhóm hàng.", "categoryId") : [])];
    case "story": return [...title, ...at(wording(block.text, 2, 600), "text")];
    default: return title;
  }
});

const startsWith = (path: Path, start: Path) => start.every((part, index) => path[index] === part);
/** The first message about one field, or about anything inside it. */
export const problemAt = (problems: readonly Problem[], ...path: Path): string | undefined =>
  problems.find((problem) => startsWith(problem.path, path))?.message;

/** Reasons the server gives for one place of the page. */
export const serverProblems = (details: readonly { path: Path; code: string }[]): Problem[] => details.flatMap(({ path, code }) =>
  path[0] === "config" ? [{ path: path.slice(1), message: code === "not_in_shop" ? "Mục này không còn trong cửa hàng. Hãy chọn lại." : "Nội dung này chưa hợp lệ." }] : []);

/** A block that still misses its goods would only show an error in the preview, so it waits. */
export const previewOf = (page: StorefrontPage): StorefrontPage => {
  const waiting = new Set(problemsOf(page).filter(({ path }) => path.some((part) => typeof part === "string" && /Ids?$/.test(part))).map(({ path }) => path[1]));
  return { ...page, home: page.home.filter((_block, index) => !waiting.has(index)) };
};

export type TodoText = { text: string; tab?: string; link?: string; block?: number };
export const todoText = ({ code, path }: TodoItem): TodoText => {
  switch (code) {
    case "PICKUP_BRANCH": return { text: "Cần một chi nhánh cho khách nhận hàng.", tab: "branch-manager", link: "Mở chi nhánh" };
    case "STOCKED_PRODUCT": return { text: "Cần ít nhất một sản phẩm đang bán, còn hàng ở chi nhánh nhận hàng.", tab: "products", link: "Mở sản phẩm" };
    case "MISSING_REFERENCE": return { text: path.includes("imageAssetId") ? "Hãy chọn lại ảnh cho khối này." : "Trang dẫn tới một nhóm hàng hoặc sản phẩm không còn nữa.", link: "Sửa khối này", ...(typeof path[1] === "number" && { block: path[1] }) };
    case "UNREADABLE_PAGE": return { text: "Bản đã lưu không đọc được. Hãy xem lại trang rồi lưu." };
    default: return { text: "Cần xem lại trang trước khi mở bán." };
  }
};
