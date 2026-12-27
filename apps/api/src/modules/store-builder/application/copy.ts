/** Normalise Vietnamese for matching only. Never write folded text to the page. */
export const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

// Keep accents in claims. In particular "giá bán" and "gia đình" must stay distinct.
const phrases = (parts: string[], flags: string) => new RegExp(
    "(?<![\\p{L}\\d_])(?:" + parts.join("|") + ")(?![\\p{L}\\d_])", flags);
const commerce = phrases([
    String.raw`giá \d+|giảm giá|giam gia|giảm \d+|giá (?:chỉ|từ|tốt|rẻ|sốc|bán|ưu đãi)|gia (?:chi tu|tot|re|soc)`,
    String.raw`ưu đãi|uu dai|khuyến m[ãạ]i|khuyen mai|miễn phí|mien phi|free ?ship|sale|rẻ nhất|re nhat`,
    String.raw`bảo hành|bao hanh|cam kết|cam ket|đổi trả|doi tra|hoàn tiền|hoan tien|đổi hàng|trả hàng`,
    String.raw`giao (?:hàng|nhanh|tận|trong|miễn|tốc|toàn|hỏa)|giao (?:hang|tan)|vận chuyển|van chuyen|ship`,
    String.raw`còn hàng|con hang|có hàng|hết hàng|sẵn hàng|hàng có sẵn|sẵn kho|tồn kho|có sẵn hôm nay|còn \d+ (?:sản phẩm|món|chiếc|cái|suất)`,
], "u");
const money = /\d+(?:[.,]\d+)*\s*(?:%|₫|(?:đ|d|vnđ|vnd|k|triệu|trieu|nghìn|ngàn|nghin|đồng(?! hồ)|dong(?! ho))(?![\p{L}\d_]))|(?<![\p{L}\d_])\d{1,3}(?:[.,]\d{3}){1,2}(?![\p{L}\d_])|https?:|www\./u;
const facts = phrases([
    String.raw`đà nẵng|hà nội|sài gòn|tp\.? ?hcm|hồ chí minh|đà lạt|huế|cần thơ|hải phòng|nha trang|vũng tàu|hải dương`,
    String.raw`địa chỉ:?\s*\d+(?: [\p{L}-]+){0,4}|(?:phố|đường|số) \d+(?: [\p{L}-]+){0,4}|\d+ (?:đường|phố) [\p{L}-]+(?: [\p{L}-]+){0,3}`,
    String.raw`\d+ năm(?! tuổi)|từ năm \d+|năm kinh nghiệm|thành lập(?: năm \d+)?`,
    String.raw`chứng (?:nhận|chỉ)(?: [\p{L}\d-]+(?: \d+)?)?|đạt chuẩn(?: [\p{L}\d-]+)?`,
    String.raw`(?:nhập khẩu|xuất xứ|sản xuất)(?: (?:từ|tại|ở))?(?: [\p{L}-]+)?|chính (?:hiệu|hãng)|chinh hang|đại lý độc quyền`,
    String.raw`uy tín(?: lâu năm)?|(?:hàng )?(?:nghìn|ngàn|triệu|\d+) khách(?: hàng)? tin dùng|tin dùng`,
    String.raw`chất lượng số (?:một|1)|nguyên liệu tự nhiên|an toàn cho bé|thương hiệu (?:nổi tiếng|hàng đầu)`,
    String.raw`apple|samsung|iphone|nike|adidas|sony|ikea|iso(?: \d+)?|haccp`,
], "gu");
const brand = /(?:[Tt]hương hiệu|[Nn]hãn hiệu|[Hh]ãng)\s+(\p{Lu}[\p{L}\d-]*)|(?<![\p{L}\d_])(?!USB\d)([A-Z][\w-]*\d[\w-]*)(?![\p{L}\d_])/gu;
const words = (text: string) => " " + text.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim() + " ";

// Questions may quote the owner's terms. Match whole numbers with units, never substrings.
const quantity = /\d+(?:[.,]\d+)*(?:\s*(?:tháng|năm|tuần|ngày|giờ|phút|%|₫))?/gu;
const conditions = /(?:bảo hành|đổi trả|giao hàng) (?:trọn đời|tận nơi|tận nhà|toàn quốc|hỏa tốc|không điều kiện)/gu;
function terms(text: string) {
    return [commerce, money, quantity, conditions].flatMap(pattern => text.match(new RegExp(pattern, "gu")) ?? []);
}

export function copyProblem(text: string, evidence: string, question = false) {
    const original = text.normalize("NFC").replace(/\s+/gu, " ");
    const value = original.toLowerCase();
    if (question) {
        const owner = new Set(terms(evidence.normalize("NFC").replace(/\s+/gu, " ").toLowerCase()));
        if (/https?:|www\./u.test(value) || terms(value).some(term => !owner.has(term))) return "commerce";
    } else if (commerce.test(value) || money.test(value)) return "commerce";
    const known = evidence.normalize("NFC").split("\n").map(words);
    const supported = (claim: string) => known.some(line => line.includes(words(claim)));
    for (const [claim] of value.matchAll(facts)) if (!supported(claim)) return "fact";
    for (const [, name, model] of original.matchAll(brand)) if (!supported(name ?? model)) return "brand-or-model";
}

export const unsafeCopy = (text: string, evidence: string) => !!copyProblem(text, evidence);
export const unsafeQuestion = (text: string, owner: string) => !!copyProblem(text, owner, true);
