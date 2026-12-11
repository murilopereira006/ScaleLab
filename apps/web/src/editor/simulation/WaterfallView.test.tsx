import type { RequestTrace } from "@scalelab/simulation-core";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { WaterfallView } from "./WaterfallView";

const trace = (traceId: number, endMs: number, outcome: RequestTrace["outcome"]): RequestTrace => ({
  traceId,
  requestClassId: "web",
  startMs: 0,
  endMs,
  outcome,
  sampled: true,
  weight: 10,
  spans: [
    { spanId: 1, parentSpanId: null, nodeId: "api", startMs: 0, endMs, queueWaitMs: 4, outcome },
    {
      spanId: 2,
      parentSpanId: 1,
      nodeId: "db",
      startMs: 5,
      endMs: endMs - 1,
      queueWaitMs: 0,
      outcome,
    },
  ],
});

const props = { nameOfNode: (id: string) => id.toUpperCase(), nameOfClass: () => "Web" };

describe("waterfall view", () => {
  it("explains that traces are simulated samples, and says when there are none", () => {
    renderWithLocale(<WaterfallView traces={[]} {...props} />, "en");
    expect(screen.getByText(/Simulated traces of a sample/)).toBeTruthy();
    expect(screen.getByText(/No traces yet/)).toBeTruthy();
  });

  it("shows time by dependency with units, queue wait and the outcome in words", () => {
    renderWithLocale(<WaterfallView traces={[trace(1, 30, "ok")]} {...props} />, "en");
    const table = screen.getByRole("table", { name: /Time of each call/ });
    const rows = within(table).getAllByRole("row");
    expect(within(table).getByRole("columnheader", { name: "Queue wait (ms)" })).toBeTruthy();
    expect(rows[1]?.textContent).toContain("API");
    expect(rows[1]?.textContent).toContain("30");
    expect(rows[1]?.textContent).toContain("Answered");
    expect(rows[2]?.textContent).toContain("DB");
    expect(screen.getByText(/stands for about 10 requests/)).toBeTruthy();
  });

  it("lets the user pick another trace, the most recent first", () => {
    renderWithLocale(
      <WaterfallView traces={[trace(1, 30, "ok"), trace(2, 50, "timeout")]} {...props} />,
      "en",
    );
    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Trace" });
    expect(select.value).toBe("2");
    expect(screen.getAllByText(/Timed out/).length).toBeGreaterThan(0);

    fireEvent.change(select, { target: { value: "1" } });
    expect(screen.getByText(/Web: 30 ms in total, Answered/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(<WaterfallView traces={[trace(1, 30, "failed")]} {...props} />, "pt-BR");
    expect(screen.getByRole("heading", { name: "Traces de requisições" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Espera na fila (ms)" })).toBeTruthy();
    expect(screen.getAllByText(/Falhou/).length).toBeGreaterThan(0);
  });
});
