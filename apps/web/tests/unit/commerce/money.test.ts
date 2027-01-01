import { describe, expect, it } from "vitest";

import { moneyText, readMoney } from "../../../src/utils/money";

describe("money parsing and formatting (FE-27)", () => {
  it("keeps fractional values with three decimals instead of stripping the dot as a thousand separator", () => {
    expect(readMoney("0.500")).toBe("0.500");
    expect(readMoney("0.250")).toBe("0.250");
    expect(readMoney("0,500")).toBe("0.500");
  });

  it("strips leading zeros on integer amounts so formatting never produces 01.000", () => {
    expect(readMoney("01000")).toBe("1000");
    expect(moneyText(readMoney("01000")!)).toBe("1.000");
    expect(readMoney("000")).toBe("0");
    expect(readMoney("00.5")).toBe("0.5");
  });

  it("still parses valid thousand-grouped Vietnamese numbers and rejects invalid strings", () => {
    expect(readMoney("490.000")).toBe("490000");
    expect(readMoney("1.250.000,5")).toBe("1250000.5");
    expect(readMoney("12,5")).toBe("12.5");
    expect(readMoney("abc")).toBeNull();
    expect(readMoney("-100")).toBeNull();
  });
});
