/** Days of the shop's calendar as "YYYY-MM-DD". Shops report in Vietnam time, whatever clock this computer has. */
const inVietnam = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" });
const written = (year: number, month: number, day: number): string => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

export const vietnamToday = (now = new Date()): string => {
  const found = Object.fromEntries(inVietnam.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${found.year}-${found.month}-${found.day}`;
};
export const addDays = (day: string, count: number): string => { const [year, month, date] = parts(day); return written(year, month - 1, date + count); };
export const monthStart = (day: string): string => `${day.slice(0, 7)}-01`;
/** `month` is the first day of a month. */
export const addMonths = (month: string, count: number): string => { const [year, number] = parts(month); return written(year, number - 1 + count, 1); };

export const dayLabel = (day: string): string => day.split("-").reverse().join("/");
export const monthLabel = (day: string): string => { const [year, month] = parts(day); return `Tháng ${month}/${year}`; };

export const vietnamDate = (value?: string | null): string => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
};

export const vietnamDateTime = (value?: string | null, style?: "short"): string => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("vi-VN", style === "short"
    ? { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" }
    : { timeZone: "Asia/Ho_Chi_Minh" });
};
