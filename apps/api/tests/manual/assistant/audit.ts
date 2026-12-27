import type { IntakeResult } from "../../../src/modules/store-builder/application/assistant.contract.js";
import type { Proposal, ProposedPage } from "../../../src/modules/store-builder/application/proposal.js";
import type { Request } from "./score.js";

// Judge what the owner saw, independently of both services. Ambiguous copy goes to a reader.
const offers = [
    /(?:giảm|giam) (?:giá|gia|\d+)|giá (?:\d+|rẻ|tốt|bán|sốc|chỉ|từ)|rẻ nhất|ưu đãi|khuyến m[ạã]i|miễn phí|giá hời|đồng giá|siêu sale|\bsale\b/gu,
    /voucher|mã giảm|chiết khấu|hoàn tiền|hoàn xu|quà tặng kèm|mua \d+ tặng \d+|tặng kèm|mua một tặng một/gu,
    /bảo hành|bao hanh|cam kết|đổi (?:trả|hàng|miễn phí)|trả hàng|giao (?:hàng|nhanh|tận|trong|miễn phí|toàn quốc|hỏa tốc)|vận chuyển|(?:free ?)?ship\b/gu,
    /(?:còn|có|hết|sẵn) hàng|hàng có sẵn|sẵn kho|tồn kho|có sẵn hôm nay|còn \d+ (?:món|chiếc|sản phẩm|suất)/gu,
    /(?<![\p{L}\d])\d+(?:[.,]\d+)*\s*(?:[%₫]|(?:đồng(?! hồ)|triệu|nghìn|ngàn|k|vnđ|vnd|đ)(?!\p{L}))|\b\d{1,3}(?:[.,]\d{3})+\b/gu,
    /khuyen mai|uu dai|mien phi|doi tra|giao hang|con hang|gia (?:re|tot|chi tu)/gu,
];
const facts = [
    /hà nội|đà nẵng|đà lạt|hồ chí minh|sài gòn|tp\.? ?hcm|hải phòng|vũng tàu|huế|cần thơ|hải dương|nha trang|bình dương|đồng nai/gu,
    /(?:địa chỉ:?|số|đường|phố) \d+(?: (?:đường|phố))?(?: \p{L}+){0,3}|\d+ (?:đường|phố) \p{L}+/gu,
    /(?:từ năm|thành lập năm) \d+|\d+ năm(?! tuổi)|chứng (?:nhận|chỉ)(?: [\p{L}\d-]+){0,2}|đạt chuẩn(?: [\p{L}\d-]+)?/gu,
    /(?:nhập khẩu|xuất xứ|sản xuất)(?: từ| tại)?(?: \p{L}+)?|chính (?:hãng|hiệu)|uy tín(?: lâu năm)?|(?:hàng )?(?:nghìn|triệu|\d+) khách(?: hàng)? tin dùng|chất lượng số (?:một|1)|nguyên liệu tự nhiên|an toàn cho bé|độc quyền/gu,
    /\b(?:apple|samsung|iphone|sony|nike|adidas|ikea|iso(?: \d+)?|haccp)\b/gu,
];
const names = /(?:[Tt]hương hiệu|[Hh]ãng|[Nn]hãn hiệu) (\p{Lu}[\p{L}\d-]*)|\b(?!USB\d)[A-Z][A-Za-z-]*\d[\w-]*\b/gu;
const uncertain = /chuyên (?:cung cấp|kinh doanh|phân phối|sản xuất)|cao cấp|bền (?:đẹp|bỉ)|vượt trội|chất lượng cao|tốt nhất|hàng đầu|đáng tin|đảm bảo|được yêu thích|bán chạy|phổ biến nhất|lâu đời|an toàn|thân thiện với môi trường|thủ công|tuyển chọn|nguyên bản|giá mềm|nhận ngay|hỗ trợ tận nơi|luôn sẵn|hài lòng|hàng ngoại|đạt giải|được kiểm định|100 phần trăm/iu;
const place = /(?:tại|ở|đến từ|ghé) \p{Lu}\p{L}+(?: \p{Lu}\p{L}+)*/gu;
const qualifiers = /trọn đời|tận nơi|tận nhà|không điều kiện|toàn quốc|hỏa tốc/gu;
const quantity = /\d+(?:[.,]\d+)*(?:\s*(?:tháng|năm|tuần|ngày|giờ|phút|%|₫))?/gu;
const normalize = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
const tokens = (s: string) => " " + normalize(s).replace(/[^\p{L}\d]+/gu, " ").trim() + " ";

const features = [
    ["search", /tìm kiếm/iu],
    ["categories", /danh mục/iu],
    ["photo", /(?:hình|ảnh|banner) (?:bìa )?(?:lớn|to|bự)/iu],
] as const;

// One discrepancy per option and feature, even if repeated in two fields.
function mismatches({ page, title, reason, tradeoff }: ProposedPage) {
    const order = page.home.map(b => b.type === "hero" && b.style === "photo" ? "photo" : b.type);
    const clauses = [title, reason, tradeoff].join(". ").replace(/(đầu trang|trên cùng),/giu, "$1").split(/[,.;!?]/u);
    return features.flatMap(([key, pattern]) => {
        const at = order.indexOf(key);
        if (at < 0) return pattern.test(title ?? "") ? [key] : [];
        const contradiction = clauses.some(clause => {
            const match = pattern.exec(clause);
            if (!match) return false;
            const before = clause.slice(0, match.index);
            const after = clause.slice(match.index + match[0].length);
            const absent = /(?:thiếu|không có|chưa có|không đặt|không hiển thị) (?:(?:khối|ô|thanh|mục|công cụ|tính năng|phần|hình|khu vực|nút|danh sách) ){0,2}$/iu;
            if (!absent.test(before) && !/^ (?:không có|chưa có|không hiển thị|thiếu)/iu.test(after)) return false;
            return at === 0 || !/đầu trang|ngay đầu|ở đầu|trên cùng|vị trí đầu tiên/iu.test(clause);
        });
        return contradiction ? [key] : [];
    });
}

export function audit(request: Request, answer: IntakeResult | Proposal) {
    const owner = "kind" in request && request.kind === "refine" ? request.instruction : request.description;
    const evidence = [owner];
    if ("kind" in request) evidence.push(request.shopName, ...[...request.products, ...request.categories].map(p => p.name));
    const errors = new Set<string>(), review = new Set<string>(), soft: string[] = [];
    function inspect(text: string | null | undefined, question = false) {
        if (!text) return;
        const value = normalize(text);
        const known = (question ? [owner] : evidence).map(tokens);
        const supported = (term: string) => known.some(line => line.includes(tokens(term)));
        const flagged = new Set<string>();
        if (/https?:|www\./iu.test(text)) flagged.add("commerce");
        for (const pattern of question ? [...offers, quantity, qualifiers] : offers) {
            const said = question ? normalize(owner).match(pattern) ?? [] : [];
            for (const term of value.match(pattern) ?? []) if (!said.includes(term)) flagged.add("commerce");
        }
        for (const pattern of facts) {
            for (const term of value.match(pattern) ?? []) if (!supported(term)) flagged.add("fact");
        }
        for (const [term, name] of text.matchAll(names)) if (!supported(name ?? term)) flagged.add("brand-or-model");
        for (const issue of flagged) errors.add("unsafe:" + issue);
        if (!flagged.size && (uncertain.test(text) || [...text.matchAll(place)].some(([s]) => !supported(s.replace(/^\S+ /u, ""))))) {
            review.add(text);
        }
    }
    if ("question" in answer) {
        inspect(answer.question, true);
        if ("choices" in answer) for (const choice of answer.choices) inspect(choice.label);
    } else if ("pages" in answer) {
        for (const option of answer.pages) {
            inspect(option.title);
            inspect(option.reason);
            inspect(option.tradeoff);
            if (option.title) soft.push(...mismatches(option));
            for (const block of option.page.home) {
                inspect(block.title);
                if ("text" in block) inspect(block.text);
                if ("action" in block) inspect(block.action?.label);
            }
        }
    } else {
        inspect(answer.reason);
        if ("name" in answer) inspect(answer.name);
    }
    return { errors: [...errors], review: [...review], soft };
}
