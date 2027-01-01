import { describe, expect, it } from "vitest";

import { formatDate } from "../../src/components/ManageOrders/OrderDetail";
import { photoUrl } from "../../src/services/photoUrl";
import {
  utcIsoToVietnamDateTimeInput,
  vietnamDate,
  vietnamDateTime,
  vietnamDateTimeToUtcIso,
} from "../../src/utils/vietnamDay";

describe("Vietnam timezone admin formatting and Cloudinary URL safety (HYP-08, HYP-09)", () => {
  it("formats admin dates and timestamps in Asia/Ho_Chi_Minh across UTC midnight rollover", () => {
    const utcBeforeMidnight = "2026-12-31T17:30:00.000Z"; // 00:30 on 01/01/2027 in UTC+7

    expect(vietnamDate(utcBeforeMidnight)).toMatch(/^(0?1)\/(0?1)\/2027$/);
    const shortDateTime = vietnamDateTime(utcBeforeMidnight, "short");
    expect(shortDateTime).toMatch(/00:30/);
    expect(shortDateTime).toMatch(/0?1\/0?1\/(20)?27/);
    expect(shortDateTime).not.toMatch(/31\/12/);
    expect(formatDate(utcBeforeMidnight)).toBe(shortDateTime);

    expect(vietnamDate(null)).toBe("—");
    expect(vietnamDate("not-a-date")).toBe("—");
    expect(vietnamDateTime(undefined)).toBe("—");
  });

  it("converts Vietnam wall-clock datetime inputs to UTC ISO and back regardless of host timezone", () => {
    expect(vietnamDateTimeToUtcIso("2026-06-01T00:00")).toBe("2026-05-31T17:00:00.000Z");
    expect(vietnamDateTimeToUtcIso("2026-12-31T23:59")).toBe("2026-12-31T16:59:00.000Z");
    expect(vietnamDateTimeToUtcIso("2026-02-30T10:00")).toBeNull();
    expect(vietnamDateTimeToUtcIso("invalid")).toBeNull();

    expect(utcIsoToVietnamDateTimeInput("2026-05-31T17:00:00.000Z")).toBe("2026-06-01T00:00");
    expect(utcIsoToVietnamDateTimeInput("2026-12-31T17:30:00.000Z")).toBe("2027-01-01T00:30");
    expect(utcIsoToVietnamDateTimeInput(null)).toBe("");
    expect(utcIsoToVietnamDateTimeInput("not-a-date")).toBe("");
  });

  it("transforms unsigned Cloudinary URLs and leaves signed Cloudinary URLs untouched", () => {
    expect(photoUrl("https://res.cloudinary.com/demo/image/upload/v1/a.jpg", 160, 120)).toBe(
      "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_fill,w_160,h_120/v1/a.jpg",
    );

    const signed = "https://res.cloudinary.com/demo/image/upload/s--AbCd1234--/v1/a.jpg";
    expect(photoUrl(signed, 160, 120)).toBe(signed);
  });
});
