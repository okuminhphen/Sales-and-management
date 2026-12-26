import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("không tải font Google hoặc dùng lời quảng cáo chưa kiểm chứng", () => {
  const root = join(__dirname, "../../..");
  const sources = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(tsx?|s?css)$/.test(file))
    .map((file) => join("src", file));
  const forbidden = /fonts\.(googleapis|gstatic)\.com|Minh Anh|Hoàng Nam|Thảo Linh|\+10k|4[.,]9\s*sao|Giảm đến 70%|được yêu thích nhất|xác thực 100%/i;
  expect(["index.html", ...sources].filter((file) => forbidden.test(readFileSync(join(root, file), "utf8")))).toEqual([]);
});

it("không hiện tên HappyShop trong tiêu đề trước khi xác định cửa hàng", () => {
  expect(readFileSync(join(__dirname, "../../../index.html"), "utf8")).not.toMatch(/happyshop/i);
});
