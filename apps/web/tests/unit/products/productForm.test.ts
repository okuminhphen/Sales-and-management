import { describe, expect, it } from "vitest";
import { addValue, emptyForm, formOf, placeOf, problemText, skuRows, withKind, withKinds, writeOf, type ProductForm } from "../../../src/components/ManageProducts/productForm";
import { moneyText, readMoney } from "../../../src/utils/money";
import type { KindForm, StoreProduct } from "../../../src/services/storeProductService";

const size = { code: "size", label: "Cỡ", type: "text", max: 20 } as const;
const color = { code: "color", label: "Màu", type: "text", max: 40 } as const;
const apparel: KindForm = {
  code: "apparel", label: "Quần áo", needsAxis: false,
  required: [{ code: "material", label: "Chất liệu", type: "choice", choices: { cotton: "Cotton", linen: "Linen" } }],
  optional: [{ code: "sizeGuide", label: "Bảng số đo", type: "sizeGuide" }], axes: [size, color],
};
const phone: KindForm = {
  code: "phone", label: "Điện thoại", needsAxis: false,
  required: [{ code: "brand", label: "Thương hiệu", type: "text", max: 60 }],
  optional: [{ code: "screenInch", label: "Màn hình", type: "number", unit: "inch", min: 1, max: 100, step: 0.1 }],
  axes: [{ code: "storageGb", label: "Dung lượng", type: "number", unit: "GB", min: 1, max: 65_536, step: 1 }, color],
};
const shirt = (change: Partial<ProductForm> = {}): ProductForm => ({
  ...emptyForm, name: "Áo linen", categoryId: "12", kind: "apparel", price: "490.000", attributes: { material: "linen" },
  axes: { size: ["M", "L"], color: ["Kem"] }, ...change,
});
const saved: StoreProduct = {
  id: "7", version: "3", name: "Áo linen", slug: "ao-linen", description: "Mềm", categoryId: "12", status: "active", productKind: "apparel",
  basePrice: "490000.0000", attributes: { material: "linen", sizeGuide: [{ size: "M", chestCm: 98.5 }] }, images: [], optionsLocked: true,
  options: [{ axis: "size", label: "Cỡ", values: ["M", "L"] }, { axis: "color", label: "Màu", values: ["Kem", "Đen"] }],
  variants: [{ id: "71", sku: "AO-M", priceOverride: null, choices: { size: "M", color: "Kem" }, stock: [] },
    { id: "72", sku: "AO-L", priceOverride: "520000.0000", choices: { size: "L", color: "Kem" }, stock: [] }],
  retired: [{ id: "73", sku: "AO-M-DEN", priceOverride: null, choices: { size: "M", color: "Đen" }, stock: [] }],
};

describe("the price a person types", () => {
  it.each([["490000", "490000"], ["490.000", "490000"], ["1.490.000", "1490000"], [" 490 000 ", "490000"], ["12,5", "12.5"], ["490000.5", "490000.5"], ["0", "0"]])(
    "reads %s", (typed, sent) => { expect(readMoney(typed)).toBe(sent); });
  it.each(["", "abc", "-5", "1.49.000", "1,23456", "9999999999999999"])("refuses %j", (typed) => { expect(readMoney(typed)).toBeNull(); });
  it("shows a stored price without needless zeros", () => {
    const shown = ["490000.0000", "1234567.5000", "12.5000", "0.0000", "100.0000"].map(moneyText);
    expect(shown).toEqual(["490.000", "1.234.567,5", "12,5", "0", "100"]);
    expect(shown.map(readMoney)).toEqual(["490000", "1234567.5", "12.5", "0", "100"]);
  });
});

describe("the SKUs of a product", () => {
  it("lists every combination in the order of the choices, with a suggested code", () => {
    expect(skuRows(shirt(), apparel).map(({ label, sku, offered }) => [label, sku, offered])).toEqual([
      ["M · Kem", "AO-LINEN-M-KEM", true], ["L · Kem", "AO-LINEN-L-KEM", true]]);
  });
  it("has one SKU without any choice", () => {
    expect(skuRows(shirt({ axes: {} }), apparel)).toMatchObject([{ label: "", sku: "AO-LINEN" }]);
  });
  it("keeps what was typed for a combination when another value is added", () => {
    const [first] = skuRows(shirt(), apparel);
    const edited = shirt({ skus: { [first.key]: { sku: "RIENG", price: "500000", offered: false } }, axes: { size: ["XL", "M"], color: ["Kem"] } });
    expect(skuRows(edited, apparel).map(({ sku, price, offered }) => [sku, price, offered])).toEqual([
      ["AO-LINEN-XL-KEM", "", true], ["RIENG", "500000", false]]);
  });
  it("shows a number with its unit", () => {
    expect(skuRows({ ...emptyForm, name: "Máy", axes: { storageGb: ["128"] } }, phone)[0]).toMatchObject({ label: "128 GB", sku: "MAY-128" });
  });
});

describe("adding a value to a choice", () => {
  it("tidies the text and refuses a value that is already there", () => {
    expect(addValue(shirt(), apparel, size, "  xl  ", 100)).toMatchObject({ axes: { size: ["M", "L", "xl"] } });
    expect(addValue(shirt(), apparel, size, " m ", 100)).toBe("Đã có M.");
    expect(addValue(shirt(), apparel, size, "   ", 100)).toBe("Nhập một giá trị.");
  });
  it("reads a number and keeps it in range", () => {
    const [storage] = phone.axes;
    expect(addValue(emptyForm, phone, storage, "256", 100)).toMatchObject({ axes: { storageGb: ["256"] } });
    expect(addValue(emptyForm, phone, storage, "lớn", 100)).toBe("Nhập một số, ví dụ 1.");
    expect(addValue(emptyForm, phone, storage, "0", 100)).toBe("Nhập từ 1 đến 65536 GB.");
  });
  it("stops at the number of SKUs a product may have", () => {
    expect(addValue(shirt(), apparel, color, "Đen", 3)).toBe("Một sản phẩm có tối đa 3 phân loại.");
  });
});

describe("what is sent to the server", () => {
  it("sends the whole product and remembers which SKU each line is", () => {
    const rows = skuRows(shirt(), apparel);
    const form = shirt({ description: " Mềm ", skus: { [rows[1].key]: { sku: "AO-L", price: "520.000", offered: true } }, sizeGuide: [{ size: "M", chestCm: "98,5", waistCm: "" }, {}] });
    expect(writeOf(form, apparel, "active", "3")).toEqual({
      problems: {}, skuKeys: rows.map(({ key }) => key),
      body: {
        name: "Áo linen", description: "Mềm", categoryId: "12", status: "active", version: "3", productKind: "apparel", basePrice: "490000",
        attributes: { material: "linen", sizeGuide: [{ size: "M", chestCm: 98.5 }] },
        options: [{ axis: "size", values: ["M", "L"] }, { axis: "color", values: ["Kem"] }],
        variants: [{ sku: "AO-LINEN-M-KEM", choices: { size: "M", color: "Kem" } }, { sku: "AO-L", choices: { size: "L", color: "Kem" }, priceOverride: "520000" }],
      },
    });
  });
  it("leaves out what another kind asked for, and SKUs that are not sold", () => {
    const form = { ...emptyForm, name: "Máy", kind: "phone", categoryId: "2", price: "1", attributes: { material: "linen", brand: "Volt", screenInch: "6,1" },
      axes: { size: ["M"], storageGb: ["128", "256"] } };
    const [small] = skuRows(form, phone);
    expect(writeOf({ ...form, skus: { [small.key]: { price: "", offered: false } } }, phone, "draft").body).toMatchObject({
      attributes: { brand: "Volt", screenInch: 6.1 }, options: [{ axis: "storageGb", values: [128, 256] }], variants: [{ sku: "MAY-256", choices: { storageGb: 256 } }] });
  });
  it("says at once which number cannot be read", () => {
    const [first] = skuRows(shirt(), apparel);
    expect(writeOf(shirt({ price: "rẻ", skus: { [first.key]: { price: "x", offered: true } } }), apparel, "active").problems).toEqual({
      basePrice: "Nhập giá bằng số, ví dụ 490.000.", [`price:${first.key}`]: "Nhập giá bằng số, ví dụ 490.000." });
    expect(writeOf({ ...emptyForm, kind: "phone", attributes: { screenInch: "to" } }, phone, "draft").problems).toEqual({ "attributes.screenInch": "Nhập một số." });
  });
  it("lets a draft wait for its price", () => {
    const { body, problems } = writeOf(shirt({ price: "" }), apparel, "draft");
    expect(problems).toEqual({});
    expect(body).not.toHaveProperty("basePrice");
  });
});

describe("a product that is opened again", () => {
  it("fills the form so that saving it changes nothing", () => {
    const form = formOf(saved);
    expect(form).toMatchObject({ price: "490.000", attributes: { material: "linen" }, sizeGuide: [{ size: "M", chestCm: "98,5" }], axes: { size: ["M", "L"], color: ["Kem", "Đen"] } });
    expect(writeOf(form, apparel, "active", "3").body).toMatchObject({ basePrice: "490000", variants: [
      { sku: "AO-M", choices: { size: "M", color: "Kem" } }, { sku: "AO-L", priceOverride: "520000", choices: { size: "L", color: "Kem" } }] });
  });
  it("keeps the code of a SKU that is no longer sold, and offers a new value", () => {
    const form = formOf(saved);
    const rows = skuRows({ ...form, axes: { ...form.axes, size: ["M", "L", "XL"] } }, apparel);
    expect(rows.map(({ label, sku, offered }) => [label, sku, offered])).toEqual([
      ["M · Kem", "AO-M", true], ["M · Đen", "AO-M-DEN", false], ["L · Kem", "AO-L", true], ["L · Đen", "AO-LINEN-L-DEN", false],
      ["XL · Kem", "AO-LINEN-XL-KEM", true], ["XL · Đen", "AO-LINEN-XL-DEN", true]]);
  });
  it("turns the description blocks of the old form into plain text", () => {
    const description = JSON.stringify([{ title: "Mô tả", content: "Vải mềm" }, { title: "Bảo quản", content: "Giặt tay" }]);
    expect(formOf({ ...saved, description, productKind: null, attributes: null })).toMatchObject({ description: "Vải mềm\n\nBảo quản\nGiặt tay", kind: "" });
  });
});

describe("a problem the server reports", () => {
  it("leads to the field on the screen", () => {
    const { skuKeys, body } = writeOf(shirt(), apparel, "active");
    const at = (...path: (string | number)[]) => placeOf(path, body, skuKeys);
    expect(at("variants", 1, "sku")).toBe(`sku:${skuKeys[1]}`);
    expect(at("variants", 0, "priceOverride")).toBe(`price:${skuKeys[0]}`);
    expect(at("options", 1, "values", 0)).toBe("options.color");
    expect(at("attributes", "sizeGuide", 0, "size")).toBe("attributes.sizeGuide");
    expect([at("variants"), at("name"), at("options")]).toEqual(["variants", "name", "options"]);
  });
  it("is told in words that help", () => {
    expect(problemText({ path: ["attributes", "material"], code: "invalid_type" })).toBe("Cần nhập thông tin này để mở bán.");
    expect(problemText({ path: ["variants", 0, "sku"], code: "sku_taken" })).toBe("Mã này đã dùng cho sản phẩm khác.");
    expect(problemText({ path: ["variants"], code: "too_small" })).toBe("Cần ít nhất một phân loại đang bán.");
    expect(problemText({ path: ["basePrice"], code: "invalid_format" })).toBe("Giá bán phải lớn hơn 0.");
    expect(problemText({ path: ["name"], code: "something_new" })).toBe("Kiểm tra lại ô này.");
  });
});

describe("a category with other kinds", () => {
  const sofa: KindForm = { ...apparel, code: "sofa", label: "Sofa", required: [{ code: "material", label: "Chất liệu", type: "choice", choices: { linen: "Vải lanh", wood: "Gỗ" } }], axes: [color] };
  it("keeps the kind when it is still offered", () => {
    const form = shirt();
    expect(withKinds(form, [phone, apparel])).toBe(form);
  });
  it("asks again, or takes the only kind there is", () => {
    expect(withKinds(shirt(), [phone, sofa]).kind).toBe("");
    expect(withKinds(shirt(), [phone]).kind).toBe("phone");
  });
  it("keeps the text of a field both kinds ask for, unless the new kind does not offer it", () => {
    expect(withKind(shirt(), sofa).attributes).toEqual({ material: "linen" });
    expect(withKind(shirt({ attributes: { material: "cotton", brand: "Volt" } }), sofa).attributes).toEqual({ brand: "Volt" });
  });
});
