import { describe, expect, it } from "vitest";
import { b20EarnCompatibility, getEarnCompatibility } from "./compatibility";

describe("B20 lending compatibility is fail-closed", () => {
  it("never grants lending or collateral capability based on tradability", () => {
    expect(b20EarnCompatibility.length).toBeGreaterThan(0);
    expect(b20EarnCompatibility.every((asset) => asset.chainId === 8453 && asset.tradable && !asset.lendable && !asset.collateralEligible)).toBe(true);
  });
  it("resolves catalog assets case-insensitively and does not invent unknown assets", () => {
    expect(getEarnCompatibility("nvdac")?.status).toBe("unsupported-unverified");
    expect(getEarnCompatibility("NOT-A-B20")).toBeUndefined();
  });
});
