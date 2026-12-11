import type { HybridFrame } from "@scalelab/hybrid-engine";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../../test-utils/render-with-locale";
import { FlowView } from "./FlowView";

vi.mock("./PixiFlowCanvas", () => ({
  default: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));

const frame: HybridFrame = {
  index: 0,
  startMs: 0,
  endMs: 1000,
  ratePerSecond: 50,
  nodes: [
    { nodeId: "api", mode: "discrete", arrivals: 50, utilization: 0.2, rejections: 0, queued: 0 },
  ],
  classes: [],
};

const props = {
  nodes: [
    { id: "clients", name: "Clients" },
    { id: "api", name: "API" },
  ],
  edges: [{ id: "e", from: "clients", to: "api" }],
  positions: {},
  status: "running" as const,
  speed: 1,
  frame,
  downNodeIds: [] as readonly string[],
};

function mockReducedMotion(reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("reduce"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request flow view", () => {
  it("draws the animated canvas, described in words, when motion is allowed", async () => {
    mockReducedMotion(false);
    renderWithLocale(<FlowView {...props} />, "en");
    expect(await screen.findByRole("img", { name: /Animated diagram/ })).toBeTruthy();
    expect(screen.getByText(/dots shown/)).toBeTruthy();
  });

  it("turns the particles off under prefers-reduced-motion and lists the flows as text", () => {
    mockReducedMotion(true);
    renderWithLocale(<FlowView {...props} />, "en");
    expect(screen.queryByRole("img")).toBeNull();
    expect(
      screen.getByText(/animation is off because your system asks for reduced motion/),
    ).toBeTruthy();
    expect(screen.getByText("Clients → API: 50 requests/s")).toBeTruthy();
  });

  it("marks the connections of a component that is down in the text list", () => {
    mockReducedMotion(true);
    renderWithLocale(<FlowView {...props} downNodeIds={["api"]} />, "en");
    expect(screen.getByText(/Clients → API: 50 requests\/s \(Down\)/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    mockReducedMotion(true);
    renderWithLocale(<FlowView {...props} />, "pt-BR");
    expect(screen.getByRole("heading", { name: "Fluxo de requisições" })).toBeTruthy();
    expect(screen.getByText("Clients → API: 50 requisições/s")).toBeTruthy();
  });
});
