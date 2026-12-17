import { describe, expect, it } from "vitest";

import { buildBannerPayload } from "../../../src/components/ManageBanners/ManageBanners";

describe("banner payload", () => {
  it("keeps the multipart field names expected by the upload endpoint", () => {
    const file = new File(["image"], "hero.png", { type: "image/png" });
    const payload = buildBannerPayload({ name: " Hero ", status: "active", url: " https://example.test/sale " }, file);
    expect(payload.get("name")).toBe("Hero");
    expect(payload.get("url")).toBe("https://example.test/sale");
    expect(payload.get("status")).toBe("active");
    expect(payload.get("banner")).toBe(file);
  });
});
