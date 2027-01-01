import type { Solution } from "../../modules/catalog/application/product-profiles.js";
import { abandonmentPercent } from "../../modules/commerce/application/shop-visits.js";

export type Shop = {
    solution: Solution; created: Date; draft: Date | null; source: "agent" | "manual" | null;
    published: Date | null; completed: Date | null;
    visits: number | null; checkouts: number | null; onlineOrders: number;
};
export type Session = { solution: Solution; applied: boolean; edits: number; recommended: boolean | null };
export type Run = {
    solution: Solution; kind: "options" | "refine"; status: string; error: string | null; asked: boolean;
    duration: number | null; input: number | null; output: number | null;
};
type Snapshot = { asOf: Date; from?: string; to?: string; shops: Shop[]; sessions: Session[]; runs: Run[] };

const day = 86_400_000;
const notes = [
    "0/0 hoặc — = chưa đủ dữ liệu. Ngày lọc là ngày tạo shop theo giờ Việt Nam.",
    "Nháp đầu là số gần đúng từ lúc tạo shop tới khi lưu tay hoặc dùng phương án. Hệ thống không biết lúc chọn cách tạo hay lúc ưng ý. Số chính thức do người quan sát ghi theo pilot-guide.md.",
    "PRD đặt mục tiêu ≥ 16/20 người tự làm được không cần giúp, trung vị ≤ 5 phút. Phiên dùng trong tối đa 2 lượt sửa ≥ 60%. Mở bán trong 24 giờ ≥ 50%. Đơn trong 14 ngày chưa đặt ngưỡng.",
    "Đơn hoàn tất tính lúc bàn giao hàng. Phiên và lượt trợ lý chỉ gồm dữ liệu còn lưu (7 ngày). Lưu --json sau mỗi buổi.",
    "Thời gian lượt tính từ gửi tới khi xong hoặc lỗi. Mục tiêu p95 tạo phương án ≤ 30 giây. Token chỉ cộng số đã ghi.",
    "Lượt tính theo tab, shop và ngày Việt Nam, có thể gồm bot và người quản trị. Tỷ lệ bỏ đặt hàng ước tính từ lượt mở và đơn online từ ngày đầu ghi của từng shop.",
    "Ngày đầu ghi vẫn tính cả đơn tạo trước lúc bật đếm trong cùng ngày, nên tỷ lệ bỏ đặt hàng hôm đó có thể thấp hơn thực tế.",
    "Hệ thống chưa ghi nhận nút chọn hộ và việc cần trợ giúp.",
];

function rate(numerator: number, denominator: number) {
    return { numerator, denominator, percent: denominator ? Math.round(1000 * numerator / denominator) / 10 : null };
}

function times(values: number[]) {
    values.sort((a, b) => a - b);
    const count = values.length;
    const medianMs = count ? (values[Math.floor((count - 1) / 2)]! + values[Math.floor(count / 2)]!) / 2 : null;
    return { count, medianMs, p95Ms: values[Math.ceil(count * .95) - 1] ?? null };
}

function summarize(snapshot: Snapshot, solution?: Solution) {
    const matches = (row: { solution: Solution }) => !solution || row.solution === solution;
    const shops = snapshot.shops.filter(matches);
    const recorded = shops.filter(s => s.visits !== null);
    const visits = recorded.length ? recorded.reduce((sum, s) => sum + (s.visits ?? 0), 0) : null;
    const checkouts = recorded.length ? recorded.reduce((sum, s) => sum + (s.checkouts ?? 0), 0) : null;
    const onlineOrders = recorded.reduce((sum, s) => sum + s.onlineOrders, 0);
    const drafts = (source?: Shop["source"]) => {
        const { count, medianMs } = times(shops.flatMap(s => s.draft && (!source || s.source === source) ? [+s.draft - +s.created] : []));
        return { count, medianMs };
    };
    const window = (start: "created" | "published", end: "published" | "completed", duration: number) => {
        let eligible = 0, onTime = 0, waiting = 0;
        for (const shop of shops) {
            const first = shop[start], last = shop[end];
            if (!first) continue;
            if (+snapshot.asOf - +first < duration) { waiting++; continue; }
            eligible++;
            if (last && last >= first && +last - +first <= duration) onTime++;
        }
        return { ...rate(onTime, eligible), waiting };
    };

    const sessions = snapshot.sessions.filter(matches);
    const used = sessions.filter(s => s.applied);
    const runs = snapshot.runs.filter(matches);
    const failed = runs.filter(r => r.status === "failed");
    const errors: Record<string, number> = {};
    for (const { error } of failed) {
        const code = error && ["TIMEOUT", "INVALID_PROPOSAL", "ASSISTANT_UNAVAILABLE"].includes(error) ? error : "OTHER";
        errors[code] = (errors[code] ?? 0) + 1;
    }
    const durations = (rows: Run[]) => times(rows.flatMap(r =>
        r.duration !== null && (r.status === "succeeded" || r.status === "failed") ? [r.duration] : []));
    return {
        shops: shops.length,
        traffic: { visits, checkouts, onlineOrders, abandonmentPercent: abandonmentPercent(checkouts, onlineOrders) },
        drafts: { ...drafts(), agent: drafts("agent"), manual: drafts("manual") },
        sessions: {
            ...rate(used.filter(s => s.edits <= 2).length, sessions.length),
            recommended: used.filter(s => s.recommended === true).length,
            other: used.filter(s => s.recommended === false).length,
            unknown: used.filter(s => s.recommended === null).length,
        },
        opening: window("created", "published", day),
        orders: window("published", "completed", 14 * day),
        runs: {
            succeeded: runs.filter(r => r.status === "succeeded").length, asked: runs.filter(r => r.asked).length,
            failed: failed.length, errors, ...durations(runs), optionsP95Ms: durations(runs.filter(r => r.kind === "options")).p95Ms,
            inputTokens: runs.reduce((sum, r) => sum + (r.input ?? 0), 0),
            outputTokens: runs.reduce((sum, r) => sum + (r.output ?? 0), 0),
        },
    };
}

export function pilotReport(snapshot: Snapshot) {
    const { asOf, from, to } = snapshot;
    return { asOf, from: from ?? null, to: to ?? null, total: summarize(snapshot), solutions: {
        fashion: summarize(snapshot, "fashion"), electronics: summarize(snapshot, "electronics"),
        furniture: summarize(snapshot, "furniture"), general: summarize(snapshot, "general"),
    }, notes };
}

const decimal = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const seconds = (ms: number | null) => ms === null ? "—" : decimal.format(ms / 1000) + " s";
const minutes = (ms: number | null) => ms === null ? "—" : decimal.format(ms / 60_000) + " phút";
const ratio = ({ numerator, denominator, percent }: ReturnType<typeof rate>) =>
    numerator + "/" + denominator + (percent === null ? "" : " (" + percent.toLocaleString("vi-VN") + "%)");

export function pilotTable({ asOf, from, to, total, solutions }: ReturnType<typeof pilotReport>) {
    const groups = [total, ...Object.values(solutions)];
    const lines = [
        `Shop tạo từ ${from ?? "ban đầu"} đến ${to ?? "nay"} · Đọc lúc ${asOf.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} (giờ Việt Nam)`,
        "",
    ];
    const line = (title: string, cells: (string | number)[]) =>
        lines.push(title.padEnd(31) + cells.map(cell => String(cell).padStart(16)).join("  "));
    const row = (title: string, value: (group: typeof total) => string | number) => line(title, groups.map(value));
    line("Chỉ số", ["Tổng", "Thời trang", "Điện tử", "Nội thất", "Tổng hợp"]);
    row("Shop đã tạo", g => g.shops);
    for (const [title, key] of [["Giữ nháp đầu", null], ["  Trợ lý", "agent"], ["  Tự làm", "manual"]] as const) {
        row(title + " · shop, trung vị", g => {
            const d = key ? g.drafts[key] : g.drafts;
            return d.count + " · " + minutes(d.medianMs);
        });
    }
    row("Dùng trong ≤ 2 lượt sửa", g => ratio(g.sessions));
    row("Đã dùng · đúng gợi ý", g => g.sessions.recommended);
    row("         · phương án khác", g => g.sessions.other);
    row("         · chưa xác định", g => g.sessions.unknown);
    row("Mở bán trong 24 giờ", g => ratio(g.opening));
    row("  Tạo chưa đủ 24 giờ", g => g.opening.waiting);
    row("Hoàn tất đơn trong 14 ngày", g => ratio(g.orders));
    row("  Mở chưa đủ 14 ngày", g => g.orders.waiting);
    row("Lượt vào shop", g => g.traffic.visits ?? "—");
    row("Lượt mở đặt hàng", g => g.traffic.checkouts ?? "—");
    row("Đơn online từ khi ghi lượt", g => g.traffic.visits === null ? "—" : g.traffic.onlineOrders);
    row("Tỷ lệ bỏ đặt hàng", g => g.traffic.abandonmentPercent === null ? "—" : g.traffic.abandonmentPercent.toLocaleString("vi-VN") + "%");
    row("Lượt xong", g => g.runs.succeeded);
    row("  Trong đó hỏi lại", g => g.runs.asked);
    row("Lượt lỗi", g => g.runs.failed);
    for (const code of Object.keys(total.runs.errors).sort()) row("  " + code, g => g.runs.errors[code] ?? 0);
    row("Thời gian · trung vị", g => seconds(g.runs.medianMs));
    row("Thời gian · p95", g => seconds(g.runs.p95Ms));
    row("  Riêng tạo phương án · p95", g => seconds(g.runs.optionsP95Ms));
    row("Token vào", g => g.runs.inputTokens);
    row("Token ra", g => g.runs.outputTokens);
    return [...lines, "", ...notes].join("\n");
}
