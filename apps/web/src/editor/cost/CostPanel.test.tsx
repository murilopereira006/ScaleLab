import { BUILT_IN_CATALOGS, findCatalog, type PricingCatalog } from "@scalelab/cost-estimator";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { CostPanel } from "./CostPanel";
import { DEFAULT_ASSUMPTIONS } from "./cost-footprint";
import type { CostEstimate } from "./estimate-cost";

const found = findCatalog("generic");
if (found === undefined) {
  throw new Error("No generic catalog.");
}
const catalog: PricingCatalog = found;

const estimate: CostEstimate = {
  total: 300,
  currency: "USD",
  byComponent: [
    { componentId: "db", name: "Database", amount: 200 },
    { componentId: "api", name: "API", amount: 100 },
  ],
  byItem: [
    { item: "compute.core-hour", amount: 220 },
    { item: "storage.gib-month", amount: 80 },
  ],
  result: {
    lines: [],
    missing: [{ componentId: "api", resource: "network.egress-gib", region: "generic" }],
  },
};

function setup(
  overrides: Partial<Parameters<typeof CostPanel>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const onCatalog = vi.fn();
  renderWithLocale(
    <CostPanel
      estimate={estimate}
      catalogs={BUILT_IN_CATALOGS}
      catalog={catalog}
      regions={["generic"]}
      region="generic"
      onCatalog={onCatalog}
      onRegion={() => undefined}
      assumptions={DEFAULT_ASSUMPTIONS}
      ratePerSecond={120}
      nameOfComponent={(id) => id.toUpperCase()}
      {...overrides}
    />,
    locale,
  );
  return { onCatalog };
}

describe("cost panel", () => {
  it("says it is an estimate from a catalog, not a bill, and where the prices come from", () => {
    setup();
    expect(screen.getByText(/not a bill and not a quote/)).toBeTruthy();
    expect(
      screen.getByText(/Catalog Generic cloud, version 1, prices from 2026-12-12/),
    ).toBeTruthy();
  });

  it("shows the total with its currency and the period", () => {
    setup();
    expect(screen.getByRole("status").textContent).toBe("Estimated cost for 730 hours: $300.00");
  });

  it("breaks the cost down by component and by resource, with the share of each", () => {
    setup();
    const byComponent = screen.getByRole("region", { name: "Cost by component" });
    const rows = within(byComponent).getAllByRole("row");
    expect(rows[1]?.textContent).toContain("DB");
    expect(rows[1]?.textContent).toContain("$200.00");
    expect(rows[1]?.textContent).toContain("67%");
    const byItem = screen.getByRole("region", { name: "Cost by resource" });
    expect(within(byItem).getByText("Cores")).toBeTruthy();
    expect(within(byItem).getByText("Storage")).toBeTruthy();
  });

  it("lists the prices the catalog does not have, instead of hiding them", () => {
    setup();
    expect(
      screen.getByText("API: no price for Network out in generic. The total leaves it out."),
    ).toBeTruthy();
  });

  it("writes down its assumptions", () => {
    setup();
    expect(screen.getByText(/Load: 120 requests\/s, the peak of the workload/)).toBeTruthy();
    expect(screen.getByText("Each response sent to a client weighs 10 KiB.")).toBeTruthy();
  });

  it("changes the catalog", () => {
    const { onCatalog } = setup();
    fireEvent.change(screen.getByRole("combobox", { name: "Price catalog" }), {
      target: { value: "homelab" },
    });
    expect(onCatalog).toHaveBeenCalledWith("homelab");
  });

  it("asks to complete the project when there is nothing to price", () => {
    setup({ estimate: null });
    expect(screen.getByText(/Complete the project/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByText(/não é uma fatura nem uma cotação/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Custo por componente" })).toBeTruthy();
    expect(screen.getByText("Rede de saída", { exact: false })).toBeTruthy();
  });
});
