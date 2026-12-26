type DemoGood = {
    slug: string;
    group: "Áo" | "Quần" | "Túi xách" | "Giày";
    name: string;
    description: string;
    material: string;
    price: number;
    // Choice, opening count at each pickup point, optional price for just this SKU.
    variants: [choice: string | number, garden: number, hill: number, price?: number][];
};

export const demoGoods: DemoGood[] = [
    {
        slug: "ao-thun-ke", group: "Áo", name: "Áo thun kẻ ngang", material: "cotton", price: 159000,
        description: "Áo cổ tròn, tay lỡ. Sọc xanh rêu trên nền kem, mặc cùng quần bò rất hợp.",
        variants: [["S", 3, 6], ["M", 8, 4], ["L", 5, 2], ["XL", 2, 0]],
    },
    {
        slug: "ao-so-mi-lanh", group: "Áo", name: "Áo sơ mi lanh tay ngắn", material: "linen", price: 329000,
        description: "Cổ mở, dáng suông, có túi nhỏ bên ngực trái. Áo màu đất nung, mặc ngoài áo thun cũng đẹp.",
        variants: [["S", 2, 4], ["M", 5, 3], ["L", 6, 1], ["XL", 1, 0]],
    },
    {
        slug: "ao-khoac-len", group: "Áo", name: "Áo khoác len cài cúc", material: "wool", price: 419000,
        description: "Len xanh dịu, cổ chữ V và hàng cúc nâu. Gấu áo và cổ tay đan bo.",
        variants: [["S", 0, 0], ["M", 3, 2], ["L", 2, 4]],
    },
    {
        slug: "quan-bo-ong-dung", group: "Quần", name: "Quần bò ống đứng", material: "denim", price: 389000,
        description: "Quần xanh chàm cạp cao, ống thẳng từ gối xuống. Hai túi trước có đường chỉ màu mật ong.",
        variants: [["27", 2, 3], ["28", 5, 2], ["29", 4, 1], ["30", 3, 2]],
    },
    {
        slug: "quan-lanh-ong-rong", group: "Quần", name: "Quần lanh ống rộng", material: "linen", price: 289000,
        description: "Quần màu cát có dây rút ở eo và hai túi bên. Ống rộng, dài tới mắt cá chân.",
        variants: [["S", 4, 1], ["M", 6, 5], ["L", 3, 2]],
    },
    {
        slug: "quan-dui-tui-hop", group: "Quần", name: "Quần đùi túi hộp", material: "cotton", price: 219000,
        description: "Quần xanh ô liu dài trên gối. Hai túi hộp có nắp để đựng chìa khóa và điện thoại.",
        variants: [["S", 3, 2], ["M", 8, 6], ["L", 2, 4], ["XL", 1, 0]],
    },
    {
        slug: "tui-vai-quai-doi", group: "Túi xách", name: "Túi vải hai quai", material: "canvas", price: 149000,
        description: "Túi đeo vai đáy rộng, vừa sổ khổ A4. Túi nhỏ phía trước để lấy đồ cho tiện.",
        variants: [["Kem", 7, 3], ["Xanh rêu", 4, 2], ["Nâu", 1, 3]],
    },
    {
        slug: "tui-deo-cheo", group: "Túi xách", name: "Túi đeo chéo nắp gập", material: "faux_leather", price: 269000,
        description: "Thân túi bo tròn, khóa cài màu đồng. Dây đeo có thể chỉnh dài ngắn.",
        variants: [["Nâu hạt dẻ", 3, 1], ["Đen", 5, 2, 289000]],
    },
    {
        slug: "tui-day-rut", group: "Túi xách", name: "Túi dây rút đáy tròn", material: "canvas", price: 199000,
        description: "Túi nhỏ xách tay, miệng túi luồn dây thắt nơ. Đáy tròn giúp túi đứng được trên bàn.",
        variants: [["Hồng đất", 2, 5], ["Xanh biển", 4, 3]],
    },
    {
        slug: "giay-vai-co-thap", group: "Giày", name: "Giày vải cổ thấp", material: "canvas", price: 349000,
        description: "Giày buộc dây màu kem, mũi tròn bọc cao su. Viền đế có một sọc xanh nhỏ.",
        variants: [[36, 4, 2], [37, 5, 3], [38, 2, 4], [39, 1, 0]],
    },
    {
        slug: "giay-luoi-da", group: "Giày", name: "Giày lười da nâu", material: "leather", price: 659000,
        description: "Da nâu sẫm, đế thấp. Đường chỉ nổi chạy quanh mũi và một đai ngang mu bàn chân.",
        variants: [[39, 1, 2], [40, 4, 1], [41, 3, 2], [42, 0, 2, 689000]],
    },
    {
        slug: "giay-bup-be", group: "Giày", name: "Giày búp bê thắt nơ", material: "faux_leather", price: 279000,
        description: "Giày đỏ mận đế bệt, mũi tròn. Nơ nhỏ cùng màu nằm ngay trên viền giày.",
        variants: [[35, 2, 0], [36, 4, 5], [37, 6, 2], [38, 1, 2]],
    },
];
