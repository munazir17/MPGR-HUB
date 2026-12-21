import { describe, expect, it } from "vitest";
import { b20EarnCompatibility, getEarnCompatibility } from "./compatibility";

describe("B20 lending compatibility is fail-closed", () => {
  it("separates permissionless trading, verified Aave configuration, and MPGR transaction enablement", () => {
    expect(b20EarnCompatibility.length).toBeGreaterThan(0);
    expect(b20EarnCompatibility.every((asset) => asset.chainId === 8453 && asset.tradable && !asset.mpgrTransactionsEnabled)).toBe(true);
    for (const symbol of ["AAPLc", "AMZNc", "GOOGLc", "METAc", "MSFTc", "NVDAc", "TSLAc"]) {
      expect(getEarnCompatibility(symbol)?.aaveV4CollateralConfigured).toBe(true);
    }
    expect(getEarnCompatibility("SPCXc")?.aaveV4CollateralConfigured).toBe(false);
  });
  it("resolves catalog assets case-insensitively and does not invent unknown assets", () => {
    expect(getEarnCompatibility("nvdac")?.status).toBe("protocol-configured-actions-disabled");
    expect(getEarnCompatibility("NOT-A-B20")).toBeUndefined();
  });
});
