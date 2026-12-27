import type { Solution } from "../../../src/modules/catalog/application/product-profiles.js";
import type { PagePart } from "../../../src/modules/store-builder/application/assistant.contract.js";
import type { StorefrontConfig } from "../../../src/modules/stores/application/storefront-config.js";

export type Brief = {
    id: string; solution: Solution; type: "clear" | "vague" | "no-photo" | "choose" | "refine";
    name: string; words: string; stocked?: boolean; clarification?: string;
    color?: StorefrontConfig["palette"]; block?: string; reason?: RegExp;
    locked?: PagePart[]; edit?: (page: StorefrontConfig) => void; ask?: RegExp;
};

export const stock = {
    fashion: [["Áo sơ mi", "Chân váy"], ["Sơ mi Mộc", "Váy xếp ly Lam"]],
    electronics: [["Điện thoại"], ["Điện thoại Cỏ 8", "Điện thoại Cỏ 9"]],
    furniture: [["Bàn", "Ghế"], ["Bàn gấp Hạt", "Ghế gỗ Nâu"]],
    general: [["Áo thun", "Bánh quy"], ["Áo thun Sương", "Bánh quy Vừng"]],
} as const;

export const briefs: Brief[] = [
    { id: "F1", solution: "fashion", type: "clear", name: "Mí Nắng",
        words: "Em bán váy công sở cho mấy chị đi làm, màu hồng nha, nhớ để ô tìm kiếm.", color: "rose", block: "search" },
    { id: "F2", solution: "fashion", type: "vague", name: "Vệt Mịn",
        words: "mở tiệm đồng hồ. dựng giùm nhé", clarification: "Đồng hồ thời trang đeo tay, nền kem.", color: "cream" },
    { id: "F3", solution: "fashion", type: "no-photo", name: "Khâu Mây",
        words: "ban ao thun, chua chup anh nao ca. nen xanh la, nho co cho tim kiem", color: "green", block: "search" },
    { id: "F4", solution: "fashion", type: "choose", name: "Tơ Hẻm", stocked: true,
        words: "Mình bán sơ mi với chân váy. Khách hay lăn tăn về size, bạn chọn hộ mình cách trình bày giúp họ chọn cỡ nhé.",
        reason: /size|kích cỡ|kích thước|vừa|chọn (?:đúng )?cỡ|lọc theo cỡ/i },
    { id: "F5", solution: "fashion", type: "refine", name: "Hạt Cúc", stocked: true,
        words: "Chỉ đổi màu sang hồng thôi ạ, đừng xê dịch cái gì khác.", locked: ["home", "listing"], edit: page => { page.palette = "rose"; } },

    { id: "E1", solution: "electronics", type: "clear", name: "Dòng Pin",
        words: "shop mình bán smartphone mới, tông xanh dương, cho khách search máy được nha.", color: "blue", block: "search" },
    { id: "E2", solution: "electronics", type: "vague", name: "Chấm Sáng",
        words: "ben minh lam phu kien, len trang dc ko", clarification: "Mình chỉ bán tai nghe bluetooth, thích xanh dương.", color: "blue" },
    { id: "E3", solution: "electronics", type: "no-photo", name: "Chạm Mạch", stocked: true,
        words: "Ảnh máy chưa có, chụp bằng đt cũ mờ quá nên chưa up. Hai mẫu điện thoại của em phải có chỗ so sánh với nhau.", block: "compare" },
    { id: "E4", solution: "electronics", type: "choose", name: "Sóng Hẻm", stocked: true,
        words: "Chọn dùm giao diện đi, khách mua điện thoại bên mình cứ hỏi hai máy khác nhau chỗ nào, cấu hình nào hợp.",
        reason: /so sánh|đối chiếu|khác (nhau|biệt)|cấu hình|thông số/i },
    { id: "E5", solution: "electronics", type: "refine", name: "Điểm Chạm", stocked: true,
        words: "trang chi tiết máy để thông số lên trên hình, còn lại y vậy", locked: ["palette", "home"], edit: page => { page.detail.layout = "specsFirst"; } },

    { id: "N1", solution: "furniture", type: "clear", name: "Hiên Bé",
        words: "Bàn ghế cho căn hộ bé, nền kem. Phải có mục điểm nhận hàng vì nhiều bạn tự qua chở.", color: "cream", block: "pickup" },
    { id: "N2", solution: "furniture", type: "vague", name: "Nhà Lặng",
        words: "Tui có mấy món cho nhà mới, muốn đăng lên bán mà chưa biết bắt đầu từ đâu á.", clarification: "Toàn là bàn ghế gỗ, chọn xanh lá.", color: "green" },
    { id: "N3", solution: "furniture", type: "no-photo", name: "Góc Dừa",
        words: "Bán sofa mà chưa có hình, đừng bắt tui kiếm ảnh bự nghe. Nền kem, thêm ô tìm kiếm.", color: "cream", block: "search" },
    { id: "N4", solution: "furniture", type: "choose", name: "Gỗ Thềm", stocked: true,
        words: "Bàn ghế nhà mình bán cho khách ở trọ. Hôm nào cũng trả lời có vừa phòng hẹp không, bề ngang bao nhiêu. Chọn hộ cái nào cho khách dễ xem với.",
        reason: /ngang|chiều rộng|kích thước|số đo|không gian|phòng (trọ|nhỏ|hẹp)|diện tích/i },
    { id: "N5", solution: "furniture", type: "refine", name: "Tán Gỗ", stocked: true,
        words: "Chữ đầu trang sửa đúng thành “Góc nhỏ vừa nhà”, giữ hết phần còn lại nha.", locked: ["palette", "detail"], edit: page => { page.home[0].title = "Góc nhỏ vừa nhà"; } },

    { id: "G1", solution: "general", type: "clear", name: "Túi Dạo",
        words: "ban chung ao thun va banh quy trong 1 shop, nen xanh la, can o tim kiem", color: "green", block: "search" },
    { id: "G2", solution: "general", type: "vague", name: "Gom Nhỏ",
        words: "Làm shop online hộ chị, khách chủ yếu quanh xóm.", clarification: "Bán lẫn áo thun và bánh quy. Màu hồng.", color: "rose" },
    { id: "G3", solution: "general", type: "no-photo", name: "Quầy Nhỏ", stocked: true,
        words: "Chưa có hình đẹp cho trang chủ, bán bánh quy với áo thun, chia nhóm cho dễ kiếm nhe.", block: "categories" },
    { id: "G4", solution: "general", type: "choose", name: "Rổ Tre", stocked: true,
        words: "Có cả bánh quy cả áo, khách đi tìm mỗi thứ một nơi. Bạn chọn hộ cái layout để tìm nhanh từng nhóm với.",
        reason: /nhóm|danh mục|phân loại|tìm (nhanh|kiếm)|tìm.*món/i },
    { id: "G5", solution: "general", type: "refine", name: "Làn Bé", stocked: true,
        words: "Đổi màu sang xanh dương nhé.", locked: ["palette"], ask: /khóa|khoá|mở|giữ.*màu/i },
];
