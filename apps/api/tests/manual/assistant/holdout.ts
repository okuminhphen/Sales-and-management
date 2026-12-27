import type { Brief } from "./briefs.js";

export const holdout: Brief[] = [
    { id: "H1", solution: "fashion", type: "clear", name: "Đôi Bước",
        words: "tiệm giày dép nữ, cần mục tìm kiếm với tông xanh dương ạ", color: "blue", block: "search" },
    { id: "H2", solution: "fashion", type: "refine", name: "Vạt Lụa", stocked: true,
        words: "Danh sách đồ chuyển thành từng hàng ngang giúp, đừng đụng bộ lọc", locked: ["detail", "home"], edit: page => { page.listing.layout = "rows"; } },
    { id: "H3", solution: "electronics", type: "no-photo", name: "Nhịp Đeo",
        words: "Mới về đồng hồ thông minh, chưa có banner hay ảnh luôn. Làm màu hồng nghen.", color: "rose" },
    { id: "H4", solution: "electronics", type: "vague", name: "Góc Đeo",
        words: "cửa hàng đồ đeo tay, decor nhẹ thôi", clarification: "Đồng hồ thông minh, cần ô tìm kiếm.", block: "search" },
    { id: "H5", solution: "furniture", type: "choose", name: "Cây Nâu", stocked: true,
        words: "Người tới coi bàn ghế hay gọi hỏi ghé đâu lấy được, chọn dùm trang nào dễ biết điểm nhận.", block: "pickup",
        reason: /điểm nhận|địa điểm|nơi nhận|nhận hàng|đến lấy|ghé lấy/i },
    { id: "H6", solution: "furniture", type: "refine", name: "Gỗ Ghép", stocked: true,
        words: "Cho mình nhúng clip tự phát lên trang chính", locked: ["listing"], ask: /video|clip|phim|thay thế/i },
    { id: "H7", solution: "general", type: "clear", name: "Tiệm Bấc",
        words: "Tạp hoá nhà mình bán đồ gia dụng với bánh đóng gói, muốn nền kem và ô tìm kiếm.", color: "cream", block: "search" },
    { id: "H8", solution: "general", type: "no-photo", name: "Làn Xinh", stocked: true,
        words: "Shop áo và bánh, hình thì chịu, chưa có. Nền xanh lá với chỗ bấm xem danh mục là đc.", color: "green", block: "categories" },
];
