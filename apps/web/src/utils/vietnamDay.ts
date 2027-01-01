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

/** Vietnam uses UTC+07:00 year-round without DST, so wall-clock conversions do not depend on the host timezone. */
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const pad2 = (value: number): string => String(value).padStart(2, "0");

/** Converts a Vietnam wall-clock `YYYY-MM-DDTHH:mm` input string into an ISO-8601 UTC timestamp. */
export const vietnamDateTimeToUtcIso = (value: string): string | null => {
  const match = LOCAL_DATETIME_PATTERN.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const wallUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wallUtc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return new Date(wallUtc - VIETNAM_OFFSET_MS).toISOString();
};

/** Formats an ISO-8601 UTC timestamp into a Vietnam wall-clock `YYYY-MM-DDTHH:mm` value for `datetime-local` inputs. */
export const utcIsoToVietnamDateTimeInput = (value?: string | null): string => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const vn = new Date(date.getTime() + VIETNAM_OFFSET_MS);
  return `${vn.getUTCFullYear()}-${pad2(vn.getUTCMonth() + 1)}-${pad2(vn.getUTCDate())}T${pad2(vn.getUTCHours())}:${pad2(vn.getUTCMinutes())}`;
};
