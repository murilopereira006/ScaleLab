import { describe, expect, it } from "vitest";
import { findCatalog } from "../catalogs";
import { totalOf } from "./cost-line";
import { HOURS_PER_YEAR, onPremiseCost } from "./on-premise-cost";

const homelab = findCatalog("homelab");
const generic = findCatalog("generic");
if (homelab === undefined || generic === undefined) {
  throw new Error("A catalog is missing.");
}
// Homelab: a machine of 8 cores bought for 900, worth 100 after 5 years; 15 W idle, 65 W peak,
// PUE 1; 0.15 per kWh.

describe("on-premise cost", () => {
  const year = HOURS_PER_YEAR;

  it("spreads the price less the residual value over the hours of the life of the machine", () => {
    const result = onPremiseCost(
      { componentId: "api", cores: 8, hours: year, averageUtilization: 0 },
      homelab,
      "home",
    );
    const amortization = result.lines.find((line) => line.item === "hardware.amortization");

    // (900 - 100) over 5 years: 160 for each year of a whole machine.
    expect(amortization?.amount).toBeCloseTo(160, 9);
    expect(amortization?.unit).toBe("machine-hour");
  });

  it("charges a component the share of the machine that its cores are", () => {
    const whole = totalOf(
      onPremiseCost(
        { componentId: "a", cores: 8, hours: 1000, averageUtilization: 0.5 },
        homelab,
        "home",
      ),
    );
    const half = totalOf(
      onPremiseCost(
        { componentId: "a", cores: 4, hours: 1000, averageUtilization: 0.5 },
        homelab,
        "home",
      ),
    );
    expect(half).toBeCloseTo(whole / 2, 9);
  });

  it("draws the idle power doing nothing and the peak power flat out, and charges the kWh", () => {
    const energy = (averageUtilization: number) =>
      onPremiseCost(
        { componentId: "a", cores: 8, hours: 1000, averageUtilization },
        homelab,
        "home",
      ).lines.find((line) => line.item === "power.kwh");

    expect(energy(0)?.quantity).toBeCloseTo(15, 9);
    expect(energy(1)?.quantity).toBeCloseTo(65, 9);
    expect(energy(0.5)?.quantity).toBeCloseTo(40, 9);
    expect(energy(0.5)?.amount).toBeCloseTo(40 * 0.15, 9);
    // Beyond the range it is held at the range.
    expect(energy(3)?.quantity).toBeCloseTo(65, 9);
  });

  it("is zero for a catalog with no machine, and for no cores or no time", () => {
    expect(
      onPremiseCost(
        { componentId: "a", cores: 8, hours: 10, averageUtilization: 0.5 },
        generic,
        "generic",
      ).lines,
    ).toEqual([]);
    expect(
      onPremiseCost(
        { componentId: "a", cores: 0, hours: 10, averageUtilization: 0.5 },
        homelab,
        "home",
      ).lines,
    ).toEqual([]);
    expect(
      onPremiseCost(
        { componentId: "a", cores: 8, hours: 0, averageUtilization: 0.5 },
        homelab,
        "home",
      ).lines,
    ).toEqual([]);
  });

  it("says that the price of the electricity is missing when the catalog has none for the place", () => {
    const result = onPremiseCost(
      { componentId: "a", cores: 8, hours: 10, averageUtilization: 0.5 },
      homelab,
      "elsewhere",
    );
    expect(result.lines.map((line) => line.item)).toEqual(["hardware.amortization"]);
    expect(result.missing).toEqual([
      { componentId: "a", resource: "power.kwh", region: "elsewhere" },
    ]);
  });
});
