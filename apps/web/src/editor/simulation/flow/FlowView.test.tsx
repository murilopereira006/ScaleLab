import type { HybridFrame } from "@scalelab/hybrid-engine";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../../test-utils/render-with-locale";
import { FlowView } from "./FlowView";

vi.mock("./PixiFlowCanvas", () => ({
  default: ({ ariaLabel, describedBy }: { ariaLabel: string; describedBy: string }) => (
    <div role="img" aria-label={ariaLabel} aria-describedby={describedBy} />
  ),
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

  it("describes the diagram in text for screen readers and ties it to the canvas", async () => {
    mockReducedMotion(false);
    renderWithLocale(<FlowView {...props} />, "en");
    const canvas = await screen.findByRole("img", { name: /Animated diagram/ });
    const description = document.getElementById(canvas.getAttribute("aria-describedby") ?? "");

    expect(description?.textContent).toContain(
      "At 1 s of virtual time: 2 components, 0 down, 0 saturated.",
    );
    expect(description?.textContent).toContain(
      "API: OK, utilization 20%, queue 0 calls, simulated.",
    );
    expect(description?.textContent).toContain("Sends 50 requests/s to API.");
  });

  it("says in the text description which components were added during the run", () => {
    renderWithLocale(
      <FlowView
        nodes={[
          { id: "a", name: "A" },
          { id: "cache", name: "Cache", addedLive: { afterId: "a", beforeId: "b" } },
        ]}
        edges={[]}
        positions={{}}
        status="running"
        speed={1}
        frame={frame}
        downNodeIds={[]}
      />,
      "en",
    );
    expect(screen.getByText(/Added during the run \(not in the project\): Cache/)).toBeTruthy();
  });

  it("says a component is down and counts it", () => {
    mockReducedMotion(true);
    renderWithLocale(<FlowView {...props} downNodeIds={["api"]} />, "en");
    expect(screen.getByText(/1 down/)).toBeTruthy();
    expect(screen.getByText("API: down, answering nothing.")).toBeTruthy();
  });

  it("announces the state only when asked, not at every step", () => {
    mockReducedMotion(true);
    renderWithLocale(<FlowView {...props} />, "en");
    const status = screen
      .getAllByRole("status")
      .find((element) => element.className.includes("sr-only"));
    expect(status?.textContent).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Announce the current state" }));
    expect(status?.textContent).toContain("2 components");
  });

  it("is translated to Brazilian Portuguese", () => {
    mockReducedMotion(true);
    renderWithLocale(<FlowView {...props} />, "pt-BR");
    expect(screen.getByRole("heading", { name: "Fluxo de requisições" })).toBeTruthy();
    expect(screen.getByText("Clients → API: 50 requisições/s")).toBeTruthy();
  });
});
