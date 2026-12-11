import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import type { AcceptedIntervention } from "../../simulation";
import { TimelineControls } from "./TimelineControls";

const interventions: readonly AcceptedIntervention[] = [
  {
    id: "i1",
    effectiveFromMs: 2000,
    intervention: {
      id: "i1",
      atVirtualTimeMs: 2000,
      action: { kind: "fail-node", nodeId: "api" },
    } as never,
  },
  {
    id: "i2",
    effectiveFromMs: 5500,
    intervention: {
      id: "i2",
      atVirtualTimeMs: 5500,
      action: { kind: "scale-node-replicas", nodeId: "api", replicas: 4 },
    } as never,
  },
];

function setup(
  overrides: Partial<Parameters<typeof TimelineControls>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const handlers = {
    onPause: vi.fn(),
    onResume: vi.fn(),
    onStop: vi.fn(),
    onSpeed: vi.fn(),
  };
  renderWithLocale(
    <TimelineControls
      status="running"
      speed={5}
      timeMs={3000}
      durationMs={10_000}
      interventions={interventions}
      nameOfNode={(id) => id.toUpperCase()}
      {...handlers}
      {...overrides}
    />,
    locale,
  );
  return handlers;
}

describe("timeline controls", () => {
  it("pause a running simulation, resume a paused one and stop either", () => {
    const running = setup();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(running.onPause).toHaveBeenCalledTimes(1);
    expect(running.onStop).toHaveBeenCalledTimes(1);
  });

  it("offers to resume while paused", () => {
    const paused = setup({ status: "paused" });
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(paused.onResume).toHaveBeenCalledTimes(1);
  });

  it("are disabled when nothing is playing", () => {
    setup({ status: "done" });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Pause" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Stop" }).disabled).toBe(true);
  });

  it("change the speed, including the maximum, which is infinite", () => {
    const { onSpeed } = setup();
    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Speed" });
    expect(select.value).toBe("5");
    fireEvent.change(select, { target: { value: "Infinity" } });
    expect(onSpeed).toHaveBeenCalledWith(Number.POSITIVE_INFINITY);
    expect(screen.getByRole("option", { name: "Maximum" })).toBeTruthy();
  });

  it("report the progress in virtual seconds and list the interventions in order", () => {
    setup();
    const bar = screen.getByRole("progressbar", { name: "Progress of the simulation" });
    expect(bar.getAttribute("aria-valuetext")).toBe("3 s of 10 s of virtual time");
    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["API failed at 2 s", "API scaled to 4 replicas at 5.5 s"]);
  });

  it("say so when there are no interventions, in Brazilian Portuguese", () => {
    setup({ interventions: [] }, "pt-BR");
    expect(screen.getByText("Nenhuma intervenção ainda.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pausar" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Velocidade" })).toBeTruthy();
  });
});
