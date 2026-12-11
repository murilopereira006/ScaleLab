import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import type { EngineDiagnostics } from "../../simulation";
import { DiagnosticsPanel } from "./DiagnosticsPanel";

const diagnostics: EngineDiagnostics = {
  engine: { name: "scalelab-hybrid", version: "2.0.0", modelVersions: { fluid: "1", des: "3" } },
  stepsRun: 40,
  stepCount: 600,
  virtualMs: 4000,
  wallMs: 2000,
  computeMs: 500,
  eventsProcessed: 12_000,
  heapBytes: 52_428_800,
};

describe("diagnostics panel", () => {
  it("starts closed and says it measures the engine, not the simulated system", () => {
    renderWithLocale(<DiagnosticsPanel diagnostics={diagnostics} />, "en");
    const details = screen.getByText("Engine diagnostics (for development)").closest("details");
    expect(details?.open).toBe(false);
    expect(screen.getByText(/says nothing about the simulated system/)).toBeTruthy();
  });

  it("shows duration, events, memory and engine version, each with its unit", () => {
    renderWithLocale(<DiagnosticsPanel diagnostics={diagnostics} />, "en");
    expect(screen.getByText("scalelab-hybrid, version 2.0.0")).toBeTruthy();
    expect(screen.getByText("fluid 1, des 3")).toBeTruthy();
    expect(screen.getByText("2 s")).toBeTruthy();
    expect(screen.getByText("0.5 s (25% of the real time)")).toBeTruthy();
    expect(screen.getByText(/4 s.*2 s of virtual time per real second/)).toBeTruthy();
    expect(screen.getByText("40 of 600")).toBeTruthy();
    expect(screen.getByText("12,000 events, 24,000 events per second of computing")).toBeTruthy();
    expect(screen.getByText("50 MB of JavaScript heap")).toBeTruthy();
  });

  it("says when the browser does not report memory, and when there is nothing to show yet", () => {
    const { unmount } = renderWithLocale(
      <DiagnosticsPanel diagnostics={{ ...diagnostics, heapBytes: null }} />,
      "en",
    );
    expect(screen.getByText("not reported by this browser")).toBeTruthy();
    unmount();
    renderWithLocale(<DiagnosticsPanel diagnostics={null} />, "en");
    expect(screen.getByText("Run the simulation to see the diagnostics.")).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(<DiagnosticsPanel diagnostics={diagnostics} />, "pt-BR");
    expect(screen.getByText("Diagnóstico do motor (para desenvolvimento)")).toBeTruthy();
    expect(screen.getByText("scalelab-hybrid, versão 2.0.0")).toBeTruthy();
    expect(screen.getByText("50 MB de heap JavaScript")).toBeTruthy();
  });
});
