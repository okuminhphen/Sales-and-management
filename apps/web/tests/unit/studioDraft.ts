import type { StoreDraft } from "../../src/services/storeStudio";
import type { StorefrontBlock, StorefrontPage } from "../../src/services/storefrontPage";

export const pageWith = (home: StorefrontBlock[], change: Partial<StorefrontPage> = {}): StorefrontPage => ({
  schemaVersion: 2, palette: "green", fontPair: "clean", home,
  listing: { layout: "wide", facets: ["widthCm"] }, detail: { layout: "galleryFirst" }, ...change,
});
const heroOf = (title: string): StorefrontBlock => ({ type: "hero", style: "plain", title });
const newest: StorefrontBlock = { type: "products", title: "Hàng mới", source: "newest", limit: 8 };

/** A furniture shop that has never opened, as the server describes it. */
export const draftOf = (change: Partial<StoreDraft> = {}): StoreDraft => ({
  storeId: "42", industryCode: "furniture", name: "Nếp", slug: "nep", status: "active", version: "1", draftRevisionId: "123", liveRevisionId: null,
  config: pageWith([heroOf("Góc của bạn"), newest]),
  arrangements: {
    hero: pageWith([heroOf("Góc của bạn"), newest]),
    categories: pageWith([heroOf("Góc của bạn"), { type: "categories", title: "Chọn nhóm", style: "tiles" }]),
    list: pageWith([heroOf("Góc của bạn"), { type: "finder", title: "Nhà bạn còn bao nhiêu chỗ?", field: "widthCm" }], { listing: { layout: "rows", facets: ["widthCm"] } }),
  },
  categories: ["Sofa", "Bàn ghế"], fields: [{ code: "widthCm", label: "Rộng" }, { code: "room", label: "Phòng" }], kinds: [],
  todo: [], history: [{ revisionId: "123", source: "initial", createdAt: "2026-12-25T08:00:00.000Z" }], ...change,
});
