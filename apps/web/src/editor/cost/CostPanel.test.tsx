import { BUILT_IN_CATALOGS, findCatalog, type PricingCatalog } from "@scalelab/cost-estimator";
import { fireEvent, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { CostPanel } from "./CostPanel";
import { DEFAULT_COST_ASSUMPTIONS as DEFAULT_ASSUMPTIONS } from "@scalelab/domain";
import type { CostEstimate } from "./estimate-cost";

const found = findCatalog("generic");
if (found === undefined) {
  throw new Error("No generic catalog.");
}
const catalog: PricingCatalog = found;
const aws = findCatalog("aws-us-east-1");
if (aws === undefined) {
  throw new Error("No AWS catalog.");
}
const AWS: PricingCatalog = aws;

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
  const onAssumptions = vi.fn();
  const onReset = vi.fn();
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
      onAssumptions={onAssumptions}
      onResetAssumptions={onReset}
      isCustomized={false}
      ratePerSecond={120}
      nameOfComponent={(id) => id.toUpperCase()}
      {...overrides}
    />,
    locale,
  );
  return { onCatalog, onAssumptions, onReset };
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

  it("lists every price with its unit, currency, source and the day it was checked", () => {
    setup({ catalog: AWS, regions: ["us-east-1"], region: "us-east-1" });
    const prices = screen.getByRole("region", { name: "Prices used in us-east-1" });
    const rows = within(prices).getAllByRole("row");
    expect(rows.length).toBe(AWS.prices.length + 1);
    expect(rows.map((row) => row.textContent).join("|")).toContain("0.04048 USD / core-hour");
    expect(within(prices).getAllByText("2026-12-12").length).toBeGreaterThan(0);
    expect(
      within(prices)
        .getAllByRole("link")
        .every((link) => link.getAttribute("href")?.startsWith("https://pricing.us-east-1.")),
    ).toBe(true);
  });

  it("sets an assumption, keeping the others", () => {
    const { onAssumptions } = setup();
    fireEvent.change(screen.getByRole("textbox", { name: /Size of each response/ }), {
      target: { value: "2" },
    });
    expect(onAssumptions).toHaveBeenLastCalledWith({
      ...DEFAULT_ASSUMPTIONS,
      bytesPerResponse: 2048,
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Disk IOPS that come/ }), {
      target: { value: "3000" },
    });
    expect(onAssumptions).toHaveBeenLastCalledWith({ ...DEFAULT_ASSUMPTIONS, includedIops: 3000 });
  });

  it("does not set a value that is not valid", () => {
    const { onAssumptions } = setup();
    fireEvent.change(screen.getByRole("textbox", { name: /Size of each response/ }), {
      target: { value: "0" },
    });
    expect(onAssumptions).not.toHaveBeenCalled();
  });

  it("keeps a load profile only when its stretches add up to the whole period", () => {
    const onAssumptions = vi.fn();
    function Harness() {
      const [assumptions, setAssumptions] = useState(DEFAULT_ASSUMPTIONS);
      return (
        <CostPanel
          estimate={estimate}
          catalogs={BUILT_IN_CATALOGS}
          catalog={catalog}
          regions={["generic"]}
          region="generic"
          onCatalog={() => undefined}
          onRegion={() => undefined}
          assumptions={assumptions}
          onAssumptions={(next) => {
            onAssumptions(next);
            setAssumptions(next);
          }}
          onResetAssumptions={() => undefined}
          isCustomized={false}
          ratePerSecond={120}
          nameOfComponent={(id) => id}
        />
      );
    }
    renderWithLocale(<Harness />, "en");
    fireEvent.click(screen.getByRole("button", { name: "Add a stretch" }));
    // The new stretch has no share left: the profile is not changed yet.
    expect(onAssumptions).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: /Stretch 1: share of the period/ }), {
      target: { value: "60" },
    });
    expect(screen.getByRole("alert").textContent).toContain("60%");
    expect(onAssumptions).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: /Stretch 2: share of the period/ }), {
      target: { value: "40" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Stretch 2: load as a share/ }), {
      target: { value: "10" },
    });
    expect(onAssumptions).toHaveBeenLastCalledWith({
      ...DEFAULT_ASSUMPTIONS,
      loadProfile: [
        { shareOfPeriod: 0.6, loadFraction: 1 },
        { shareOfPeriod: 0.4, loadFraction: 0.1 },
      ],
    });
    expect(screen.getByText("Average load: 64% of the peak")).toBeTruthy();
  });

  it("offers to go back to the defaults only when something was changed", () => {
    const { onReset } = setup();
    expect(
      screen
        .getByRole("button", { name: "Back to the default assumptions" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(onReset).not.toHaveBeenCalled();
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
    expect(screen.getByRole("group", { name: "Premissas de custo" })).toBeTruthy();
    expect(screen.getAllByText("Rede de saída", { exact: false }).length).toBeGreaterThan(0);
  });
});
