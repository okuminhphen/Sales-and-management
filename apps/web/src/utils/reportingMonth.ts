/** Store reporting uses Vietnam's calendar regardless of the browser/server host timezone. */
const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" });
export const reportingMonth = (date: Date): number | null => {
  if (!Number.isFinite(date.getTime())) return null;
  const parts = formatter.formatToParts(date);
  return Number(parts.find(part => part.type === "year")?.value) * 12 + Number(parts.find(part => part.type === "month")?.value) - 1;
};
