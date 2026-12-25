/**
 * What each kind of product asks for. Forms, checks, filters and storefront blocks are all derived
 * from this declaration, so a new kind needs an entry here and a sample in contracts/, no new code.
 * Agreed values: docs/platform/specs/industry-catalog.md.
 */
type Filter = "match" | "atMost";
export type Field = Readonly<{ label: string; filter?: Filter }> & Readonly<
    | { type: "text"; max: number }
    | { type: "choice"; choices: Readonly<Record<string, string>> }
    | { type: "number"; unit: string; min: number; max: number; step: number }
    | { type: "sizeGuide" }>;
export type Fields = Readonly<Record<string, Field>>;
export type Kind = Readonly<{
    label: string;
    /** Needed before the product can be sold. A draft may leave them out. */
    required: Fields;
    optional: Fields;
    /** Choices a customer makes. Every combination on sale is one SKU. */
    axes: Fields;
    /** The choices say how much is in the pack, so the product cannot be sold without one. */
    needsAxis?: boolean;
    /** Two products of this kind can be put side by side. */
    comparable?: boolean;
    /** Too big to carry home, so the customer arranges a vehicle. Shown before the order button. */
    selfTransport?: boolean;
}>;

const text = (label: string, max: number, filter?: Filter): Field => ({ type: "text", label, max, filter });
const number = (label: string, unit: string, min: number, max: number, step: number, filter?: Filter): Field =>
    ({ type: "number", label, unit, min, max, step, filter });
const choice = (label: string, choices: Record<string, string>): Field => ({ type: "choice", label, choices, filter: "match" });

const brand = text("Thương hiệu", 60, "match");
const model = text("Mẫu máy", 60);
const warrantyMonths = number("Bảo hành", "tháng", 0, 240, 1);
const ramGb = number("RAM", "GB", 1, 1024, 1, "match");
const screenInch = number("Màn hình", "inch", 1, 100, 0.1);
const widthCm = number("Rộng", "cm", 0.01, 2000, 0.01, "atMost");
const depthCm = number("Sâu", "cm", 0.01, 2000, 0.01);
const heightCm = number("Cao", "cm", 0.01, 2000, 0.01);
const sizeGuide: Field = { type: "sizeGuide", label: "Bảng số đo" };
const room = choice("Phòng", {
    living_room: "Phòng khách", bedroom: "Phòng ngủ", dining_room: "Phòng ăn", kitchen: "Bếp",
    office: "Góc làm việc", entrance: "Lối vào", outdoor: "Ngoài trời",
});

const size = text("Cỡ", 20, "match");
const color = text("Màu", 40, "match");
const finish = text("Hoàn thiện", 40, "match");
const style = text("Phân loại", 60);
const shoeSize = number("Cỡ giày", "EU", 15, 55, 0.5, "match");
const caseMm = number("Mặt đồng hồ", "mm", 10, 80, 0.5, "match");
const storageGb = number("Dung lượng", "GB", 1, 65_536, 1, "match");
const weightG = number("Khối lượng", "g", 1, 1_000_000, 1, "match");
const volumeMl = number("Thể tích", "ml", 1, 1_000_000, 1, "match");
const pieceCount = number("Số lượng", "cái", 1, 10_000, 1, "match");

const wearable = choice("Chất liệu", {
    cotton: "Cotton", linen: "Linen", silk: "Lụa", wool: "Len", denim: "Denim", synthetic: "Vải tổng hợp",
    canvas: "Vải canvas", leather: "Da", faux_leather: "Giả da", rubber: "Cao su", metal: "Kim loại", other: "Khác",
});
const furnishing = choice("Chất liệu", {
    solid_wood: "Gỗ tự nhiên", engineered_wood: "Gỗ công nghiệp", metal: "Kim loại", glass: "Kính", stone: "Đá",
    rattan: "Mây tre", fabric: "Vải", leather: "Da", faux_leather: "Giả da", plastic: "Nhựa", other: "Khác",
});
const household = choice("Chất liệu", {
    ceramic: "Gốm sứ", glass: "Thủy tinh", metal: "Kim loại", wood: "Gỗ", plastic: "Nhựa", silicone: "Silicone",
    fabric: "Vải", other: "Khác",
});

const computing = (label: string): Kind => ({
    label, required: { brand, model }, optional: { ramGb, screenInch, warrantyMonths }, axes: { storageGb, color }, comparable: true,
});
const furniture = (label: string): Kind => ({
    label, required: { room, material: furnishing, widthCm, depthCm, heightCm },
    optional: { assemblyNote: text("Lưu ý lắp ráp", 300) }, axes: { finish, color }, selfTransport: true,
});

const profiles = ["fashion", "electronics", "furniture", "general"] as const;
export type ProductProfile = (typeof profiles)[number];
/** A solution is what the shop was opened as. It shares its names with the profiles it may use. */
export type Solution = ProductProfile;

export const productProfiles: Readonly<Record<ProductProfile, Readonly<Record<string, Kind>>>> = {
    fashion: {
        apparel: { label: "Quần áo", required: { material: wearable }, optional: { sizeGuide }, axes: { size, color } },
        shoe: { label: "Giày dép", required: { material: wearable }, optional: { sizeGuide }, axes: { shoeSize, color } },
        bag: { label: "Túi xách", required: { material: wearable }, optional: { widthCm, depthCm, heightCm }, axes: { color } },
        fashion_accessory: { label: "Phụ kiện thời trang", required: {}, optional: { material: wearable }, axes: { size, color } },
    },
    electronics: {
        phone: computing("Điện thoại"),
        tablet: computing("Máy tính bảng"),
        laptop: computing("Laptop"),
        watch: { label: "Đồng hồ", required: { brand, model }, optional: { warrantyMonths }, axes: { caseMm, color }, comparable: true },
        headphone: { label: "Tai nghe", required: { brand, model }, optional: { warrantyMonths }, axes: { color }, comparable: true },
        tech_accessory: { label: "Phụ kiện điện tử", required: { brand }, optional: { model, warrantyMonths }, axes: { color } },
    },
    furniture: {
        sofa: furniture("Sofa"),
        table: furniture("Bàn"),
        chair: furniture("Ghế"),
        bed: furniture("Giường"),
        cabinet: furniture("Tủ kệ"),
    },
    general: {
        packaged: { label: "Hàng đóng gói", required: {}, optional: { brand }, axes: { weightG, volumeMl, pieceCount }, needsAxis: true },
        household: { label: "Đồ gia dụng", required: {}, optional: { brand, material: household, warrantyMonths }, axes: { size, color } },
        other: { label: "Hàng khác", required: {}, optional: {}, axes: { style } },
    },
};

export const solutionProfiles: Readonly<Record<Solution, readonly ProductProfile[]>> = {
    fashion: ["fashion"], electronics: ["electronics"], furniture: ["furniture"], general: profiles,
};

const kindsOf = (allowed: readonly ProductProfile[]) => allowed.flatMap((profile) => Object.entries(productProfiles[profile]));
const kindsByCode = new Map(kindsOf(profiles));
export const kindByCode = (code: string | null): Kind | null => (code && kindsByCode.get(code)) || null;

/** A filter reads what the product is (its attributes) or what one SKU of it is (its choices). */
export type FilterField = Readonly<{ field: Field; on: "attribute" | "choice" }>;

/** Fields a customer can filter these profiles by, in the order the kinds declare them. */
export const filtersOf = (allowed: readonly ProductProfile[]): ReadonlyMap<string, FilterField> =>
    new Map(kindsOf(allowed).flatMap(([, kind]) => {
        const on = (fields: Fields, place: FilterField["on"]) => Object.entries(fields)
            .flatMap(([code, field]): [string, FilterField][] => field.filter ? [[code, { field, on: place }]] : []);
        return [...on({ ...kind.required, ...kind.optional }, "attribute"), ...on(kind.axes, "choice")];
    }));

export const filterFields = (solution: Solution): string[] => [...filtersOf(solutionProfiles[solution]).keys()];

/** Every kind there is, for reading one from an address. */
export const kindCodes: readonly string[] = [...kindsByCode.keys()];

export const comparableKinds = (solution: Solution): string[] =>
    kindsOf(solutionProfiles[solution]).flatMap(([code, kind]) => kind.comparable ? [code] : []);

/** What the owner of a shop can choose from when arranging its page: the filters and the kinds that can be compared. */
export const pageChoices = (solution: Solution): Record<"fields" | "kinds", { code: string; label: string }[]> => ({
    fields: [...filtersOf(solutionProfiles[solution])].map(([code, { field }]) => ({ code, label: field.label })),
    kinds: comparableKinds(solution).map((code) => ({ code, label: kindByCode(code)!.label })),
});
