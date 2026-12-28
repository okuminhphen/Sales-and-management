import { fold } from "./copy.js";
import type { ProposedPage } from "./proposal.js";

// Require a page cue or a separate colour request. "Làm kem" and "lấy hồng" name goods.
const normalize = (text: string) => fold(text.replace(/(?<!\p{L})dùng(?!\p{L})/giu, "chọn"));
const colour = /(?:\b(?:nen|tong|tone|giao dien|trang) (?:mau )?|(?:^|[,.;!?]\s*|\b(?:thich|chon|muon|lam|dung|hoac) )mau |\b(?:chon|thich|muon) (?=xanh ))(xanh (?:la|reu|luc|duong|bien|lam)|hong|kem)\b/g;
const paletteOf = (name: string) => name === "hong" ? "rose" : name === "kem" ? "cream"
    : /la$|reu$|luc$/.test(name) ? "green" : "blue";
const negative = /\b(?:khong|dung|tranh|bo|hoac)\b[^,.;!?]{0,15}\b(?:nen|mau|tong|tone|xanh|hong|kem)\b/;
const missingPhotos = /\b(?:chua|khong|thieu|it)\b.{0,28}\b(?:anh|hinh|banner)\b|\b(?:anh|hinh|banner)\b.{0,18}\b(?:chua|khong) co\b/;
const search = /\b(?:(?:o|cho|muc|thanh) tim kiem|search)\b/;
const noSearch = /\b(?:khong|dung|bo|thieu) (?:(?:can|co|them|chon|dung|dat) )*(?:(?:o|cho|muc|thanh) )?(?:tim kiem|search)\b/;
const pickup = /\b(?:(?:diem|noi) nhan|dia chi lay hang|(?:toi|den|ghe|qua) (?:(?:dau|shop|tiem|cua hang) )?lay|tu (?:qua )?cho)\b/;
const noPickup = new RegExp(
    String.raw`\b(?:khong|dung|bo) (?:(?:can|muon|them|ghi|hien|thi|co|cho|khach|muc|khoi|phan) )*${pickup.source}` +
    String.raw`|${pickup.source}(?: hang)?(?: thi)? khong can\b`);

/** Validate only. The service can repair all three pages and their explanations together. */
export function preferenceProblem(description: string, pages: ProposedPage[], hasPhotos = false) {
    const words = normalize(description);
    const palettes = new Set([...words.matchAll(colour)].map(match => paletteOf(match[1])));
    const wantsSearch = search.test(words) && !noSearch.test(words);
    // Keep "điểm nhấn", "tôi lấy", "từ chỗ" and "tủ cho" distinct before folding.
    const location = normalize(description.replace(/(?<!\p{L})(?:nhấn|tôi|từ|tủ)(?!\p{L})/giu, "_"));
    const wantsPickup = pickup.test(location) && !noPickup.test(location);
    for (const { page, recommended } of pages) {
        if (palettes.size === 1 && !negative.test(words) && !palettes.has(page.palette)) return "palette";
        if (wantsSearch && !page.home.some(b => b.type === "search")) return "search";
        if (wantsPickup && !page.home.some(b => b.type === "pickup")) return "pickup";
        if (!hasPhotos && recommended && missingPhotos.test(words) && page.home.some(b => b.type === "hero" && b.style === "photo")) return "needs_photos";
    }
}
