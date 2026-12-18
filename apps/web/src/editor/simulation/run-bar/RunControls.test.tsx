import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../../test-utils/render-with-locale";
import { RunControls } from "./RunControls";

function setup(
  overrides: Partial<Parameters<typeof RunControls>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const handlers = {
    onRun: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onStop: vi.fn(),
    onSpeed: vi.fn(),
  };
  renderWithLocale(
    <RunControls status="running" speed={5} canRun {...handlers} {...overrides} />,
    locale,
  );
  return handlers;
}

describe("run controls", () => {
  it("start a run when the project is complete, and not before", () => {
    const ready = setup({ status: "idle" });
    fireEvent.click(screen.getByRole("button", { name: "Run simulation" }));
    expect(ready.onRun).toHaveBeenCalledTimes(1);
  });

  it("cannot start a run while the project is incomplete", () => {
    setup({ status: "idle", canRun: false });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Run simulation" }).disabled).toBe(
      true,
    );
  });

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

  it("speak Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByRole("button", { name: "Pausar" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Velocidade" })).toBeTruthy();
  });
});
