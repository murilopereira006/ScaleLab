import type { PricingCatalog } from "../pricing/pricing-catalog";
import { EMPTY_COST, mergeCosts, priceItem, type CostResult } from "./cost-line";

export const HOURS_PER_YEAR = 8760;

/** A component that runs on machines you own, for a period. */
export interface OnPremiseUsage {
  readonly componentId: string;
  /** Cores of the machines that the component takes. */
  readonly cores: number;
  readonly hours: number;
  /** Share of those cores that is busy on average, from 0 to 1: the power drawn depends on it. */
  readonly averageUtilization: number;
}

/**
 * What a machine costs to own and to run:
 *
 * - **Amortization.** The purchase price less what the machine is worth at the end, spread over
 *   the hours of its life. A component pays the share of a machine that its cores are (a
 *   component with half the cores of a machine pays half of it).
 * - **Energy.** The machine draws its idle power plus the rest of the way to its peak power in
 *   proportion to how busy it is; the room needs `pue` times that. The component pays its share
 *   of the kilowatt-hours at the price of the catalog.
 *
 * It says nothing about the people, the room or the network of the machine.
 */
export function onPremiseCost(
  usage: OnPremiseUsage,
  catalog: PricingCatalog,
  region: string,
): CostResult {
  const profile = catalog.onPremise;
  if (profile === undefined || usage.cores === 0 || usage.hours === 0) {
    return EMPTY_COST;
  }
  const { hardware, power } = profile;
  const share = usage.cores / hardware.cores;
  const machineHours = share * usage.hours;

  const pricePerMachineHour =
    (hardware.purchasePrice - hardware.residualValue) / (hardware.lifetimeYears * HOURS_PER_YEAR);
  const amortization: CostResult = {
    lines: [
      {
        componentId: usage.componentId,
        item: "hardware.amortization",
        quantity: machineHours,
        unit: "machine-hour",
        unitPrice: pricePerMachineHour,
        amount: machineHours * pricePerMachineHour,
        currency: catalog.currency,
      },
    ],
    missing: [],
  };

  const utilization = Math.min(1, Math.max(0, usage.averageUtilization));
  const watts = power.idleWatts + (power.peakWatts - power.idleWatts) * utilization;
  const kilowattHours = (watts * power.pue * machineHours) / 1000;
  return mergeCosts(
    amortization,
    priceItem(catalog, region, usage.componentId, "power.kwh", kilowattHours),
  );
}
