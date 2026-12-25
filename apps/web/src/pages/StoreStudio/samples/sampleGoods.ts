import type { ShopFilter, ShopFilters, ShopProduct, ShopProductPage, ShopProductRow, ShopSku, Labelled, ShopGoods } from "../../../services/shopProductService";
import bag from "./bag.svg";
import groceries from "./groceries.svg";
import phone from "./phone.svg";
import shirt from "./shirt.svg";
import shoe from "./shoe.svg";
import sofa from "./sofa.svg";
import table from "./table.svg";
import watch from "./watch.svg";

type Group = { id: string; name: string };
type Fact = Labelled & { value: string; /** The way a customer filters by it. */ key?: string | number };
type Sample = {
  name: string; group: RegExp; image: string; kind: NonNullable<ShopProduct["kind"]>; price: number; about: string;
  facts: Fact[]; option?: Labelled & { values: string[] };
};

const kind = (code: string, label: string, { comparable = false, selfTransport = false } = {}) => ({ code, label, comparable, selfTransport });
const material = (key: string, value: string): Fact => ({ code: "material", label: "Chất liệu", value, key });
const brand = (value: string): Fact => ({ code: "brand", label: "Thương hiệu", value, key: value.toLowerCase() });
const model = (value: string): Fact => ({ code: "model", label: "Mẫu máy", value });
const ram = (gb: number): Fact => ({ code: "ramGb", label: "RAM", value: `${gb} GB`, key: String(gb) });
const inch = (value: string): Fact => ({ code: "screenInch", label: "Màn hình", value: `${value} inch` });
const size = (width: number, depth: number, height: number): Fact[] => [
  { code: "widthCm", label: "Rộng", value: `${width} cm`, key: width },
  { code: "depthCm", label: "Sâu", value: `${depth} cm` }, { code: "heightCm", label: "Cao", value: `${height} cm` }];
const room = (key: string, value: string): Fact => ({ code: "room", label: "Phòng", value, key });
const letterSize = { code: "size", label: "Cỡ" }, colour = { code: "color", label: "Màu" }, storage = { code: "storageGb", label: "Dung lượng" };

const clothes: Sample[] = [
  { name: "Áo sơ mi linen", group: /áo/i, image: shirt, kind: kind("apparel", "Quần áo"), price: 490_000, about: "Vải linen mỏng, mặc được cả ngày nóng.",
    facts: [material("linen", "Linen")], option: { ...letterSize, values: ["S", "M", "L"] } },
  { name: "Túi da mini", group: /túi/i, image: bag, kind: kind("bag", "Túi xách"), price: 790_000, about: "Vừa điện thoại, ví và chìa khóa.",
    facts: [material("leather", "Da")], option: { ...colour, values: ["Nâu", "Đen"] } },
  { name: "Giày dạo phố", group: /giày/i, image: shoe, kind: kind("shoe", "Giày dép"), price: 650_000, about: "Đế mềm cho người đi bộ nhiều.",
    facts: [material("canvas", "Vải canvas")], option: { code: "shoeSize", label: "Cỡ giày", values: ["38", "39", "40"] } },
];
const devices: Sample[] = [
  { name: "Điện thoại Nova", group: /điện thoại|điện tử/i, image: phone, kind: kind("phone", "Điện thoại", { comparable: true }), price: 8_490_000, about: "Máy gọn, dùng một tay.",
    facts: [brand("Volt"), model("Nova"), ram(8), inch("6,1")], option: { ...storage, values: ["128", "256"] } },
  { name: "Điện thoại Nova Max", group: /điện thoại|điện tử/i, image: phone, kind: kind("phone", "Điện thoại", { comparable: true }), price: 11_990_000, about: "Màn hình lớn để xem phim.",
    facts: [brand("Volt"), model("Nova Max"), ram(12), inch("6,7")], option: { ...storage, values: ["256", "512"] } },
  { name: "Đồng hồ Motion", group: /đồng hồ|điện tử/i, image: watch, kind: kind("watch", "Đồng hồ", { comparable: true }), price: 2_490_000, about: "Dây silicone, đeo được khi tập.",
    facts: [brand("Motion"), model("M1")], option: { code: "caseMm", label: "Mặt đồng hồ", values: ["40", "44"] } },
];
const furniture: Sample[] = [
  { name: "Sofa hai chỗ", group: /sofa|nội thất/i, image: sofa, kind: kind("sofa", "Sofa", { selfTransport: true }), price: 6_490_000, about: "Vải dệt, chân gỗ, đặt vừa phòng khách nhỏ.",
    facts: [room("living_room", "Phòng khách"), material("fabric", "Vải"), ...size(160, 82, 75)], option: { ...colour, values: ["Kem", "Xám"] } },
  { name: "Sofa góc", group: /sofa|nội thất/i, image: sofa, kind: kind("sofa", "Sofa", { selfTransport: true }), price: 12_900_000, about: "Cho phòng khách từ 20 m².",
    facts: [room("living_room", "Phòng khách"), material("fabric", "Vải"), ...size(240, 160, 80)] },
  { name: "Bàn trà tròn", group: /bàn|nội thất/i, image: table, kind: kind("table", "Bàn", { selfTransport: true }), price: 1_890_000, about: "Mặt gỗ sồi, không cạnh nhọn.",
    facts: [room("living_room", "Phòng khách"), material("solid_wood", "Gỗ tự nhiên"), ...size(70, 70, 42)] },
];
const coffee: Sample = { name: "Cà phê rang", group: /tạp hóa/i, image: groceries, kind: kind("packaged", "Hàng đóng gói"), price: 120_000, about: "Hạt nguyên, rang vừa.",
  facts: [brand("Góc Phố")], option: { code: "weightG", label: "Khối lượng", values: ["250", "500"] } };
const units: Record<string, string> = { storageGb: "GB", caseMm: "mm", weightG: "g", shoeSize: "EU" };

const goods: Record<string, Sample[]> = {
  fashion: clothes, electronics: devices, furniture, general: [clothes[2], clothes[0], devices[0], devices[1], coffee, furniture[0], furniture[2]],
};
const money = (value: number) => `${value}.0000`;
const optionOf = ({ code, label, values }: NonNullable<Sample["option"]>) =>
  ({ code, label, values: values.map((value) => ({ code: value.toLowerCase(), label: units[code] ? `${value} ${units[code]}` : value })) });

/**
 * Goods for a shop that has none, so its owner can look at a page before adding the first product.
 * They exist in this file only: nothing here is written to the shop, and a preview sells nothing.
 */
export function sampleGoods(solution: string, groups: readonly Group[]): ShopGoods {
  const products = (goods[solution] ?? goods.general).map((sample, index): ShopProduct & Pick<Sample, "kind"> & { on: Map<string, (string | number)[]> } => {
    const id = `mau-${index + 1}`;
    const category = groups.find(({ name }) => sample.group.test(name)) ?? groups[0] ?? { id: "1", name: "Sản phẩm" };
    const option = sample.option && optionOf(sample.option);
    const variants: ShopSku[] = (option?.values ?? [null]).map((value, place) =>
      ({ id: `${id}-${place + 1}`, choices: option && value ? { [option.code]: value.code } : {}, price: money(sample.price), inStock: true }));
    return {
      id, name: sample.name, slug: id, description: sample.about, category: { ...category, slug: "" }, kind: sample.kind,
      minPrice: money(sample.price), maxPrice: money(sample.price), images: [{ url: sample.image }],
      specs: sample.facts.map(({ code, label, value }) => ({ code, label, value })), sizeGuide: null, options: option ? [option] : [], variants,
      on: new Map([...sample.facts.flatMap(({ code, key }): [string, (string | number)[]][] => key === undefined ? [] : [[code, [key]]]),
        ...(option ? [[option.code, option.values.map(({ code }) => code)] as [string, string[]]] : [])]),
    };
  });
  const row = ({ id, name, slug, kind: { code }, category, images, minPrice, maxPrice, options, specs }: (typeof products)[number]): ShopProductRow => ({
    id, name, slug, productKind: code, categoryId: category.id, image: images[0], minPrice, maxPrice, inStock: true,
    specs: [...options.map(({ code: name, label, values }) => ({ code: name, label, value: values.map((value) => value.label).join(", ") })), ...specs].slice(0, 4),
  });
  const own = new Set(["page", "limit", "sort", "q", "categoryId", "productKind", "inStock", "minPrice", "maxPrice", "id", "branchId"]);
  const orders: Record<string, (one: ShopProduct, other: ShopProduct) => number> = {
    name_asc: (one, other) => one.name.localeCompare(other.name, "vi"),
    price_asc: (one, other) => Number(one.minPrice) - Number(other.minPrice), price_desc: (one, other) => Number(other.minPrice) - Number(one.minPrice),
  };

  return {
    async list(params): Promise<ShopProductPage> {
      const query = params instanceof URLSearchParams ? params : new URLSearchParams(Object.entries(params).map(([name, value]) => [name, String(value)]));
      const is = (name: string, value: string) => !query.get(name) || query.get(name) === value;
      const names = [...new Set(query.keys())].filter((name) => !own.has(name));
      const ids = query.getAll("id");
      const words = (query.get("q") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const found = products.filter((product) => (ids.length === 0 || ids.includes(product.id)) && is("categoryId", product.category.id) && is("productKind", product.kind!.code)
        && words.every((word) => product.name.toLowerCase().includes(word))
        && Number(product.minPrice) >= Number(query.get("minPrice") || 0) && Number(product.minPrice) <= Number(query.get("maxPrice") || Infinity)
        && names.every((name) => (product.on.get(name) ?? []).some((have) => typeof have === "number"
          ? have <= Number(query.get(name)) : query.getAll(name).some((want) => want.toLowerCase() === have))));
      const order = orders[query.get("sort") ?? ""];
      const limit = Number(query.get("limit") || 12), page = Number(query.get("page") || 1);
      return { page, limit, totalItems: found.length, items: (order ? [...found].sort(order) : found).slice((page - 1) * limit, page * limit).map(row) };
    },
    async filters(categoryId): Promise<ShopFilters> {
      const shown = products.filter((product) => !categoryId || product.category.id === categoryId);
      const prices = shown.map(({ minPrice }) => Number(minPrice));
      const counts = new Map<string, number>();
      for (const { category } of products) counts.set(category.id, (counts.get(category.id) ?? 0) + 1);
      const labels = new Map(shown.flatMap(({ specs, options }) => [...specs, ...options]).map(({ code, label }) => [code, label]));
      const label = (product: (typeof products)[number], name: string, code: string) => product.options.find((option) => option.code === name)
        ?.values.find((value) => value.code === code)?.label ?? product.specs.find((spec) => spec.code === name)!.value;
      const filters = [...labels].flatMap(([code, name]): ShopFilter[] => {
        const having = shown.filter(({ on }) => on.has(code));
        const values = having.flatMap(({ on }) => on.get(code)!);
        if (values.length === 0) return [];
        const numbers = values.filter((value) => typeof value === "number");
        if (numbers.length > 0) return [{ code, label: name, how: "atMost", unit: "cm", min: Math.min(...numbers), max: Math.max(...numbers) }];
        const choices = new Map(having.flatMap((product) => (product.on.get(code) as string[]).map((value) => [value, label(product, code, value)])));
        return [{ code, label: name, how: "match", values: [...choices].map(([value, text]) => ({ code: value, label: text })) }];
      });
      return { categories: [...counts].map(([id, count]) => ({ id, count })), filters: solution === "general" && !categoryId ? [] : filters,
        minPrice: prices.length ? money(Math.min(...prices)) : null, maxPrice: prices.length ? money(Math.max(...prices)) : null };
    },
    async read(id): Promise<ShopProduct> {
      const product = products.find((one) => one.id === id);
      if (!product) throw new TypeError("No such sample");
      const { on: _on, ...shown } = product;
      return shown;
    },
    async availability(id) {
      return (products.find((one) => one.id === id)?.variants ?? []).map((sku) => ({ variantId: sku.id, available: 5 }));
    },
  };
}
