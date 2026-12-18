// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { LoadMeter } from "./LoadMeter";
import { Popover } from "./Popover";
import { SegmentedTabs } from "./SegmentedTabs";
import { StatusBadge } from "./StatusBadge";

afterEach(() => {
  cleanup();
});

describe("Button", () => {
  it("keeps its name when only the icon shows, and never submits a form by itself", () => {
    render(
      <Button icon="undo" iconOnly>
        Undo
      </Button>,
    );

    const button = screen.getByRole("button", { name: "Undo" });
    expect(button.getAttribute("type")).toBe("button");
  });
});

describe("LoadMeter", () => {
  it("reports the load as a percentage, capped at full", () => {
    render(<LoadMeter value={1.4} tone="saturated" label="CPU" />);

    expect(screen.getByRole("meter", { name: "CPU" }).getAttribute("aria-valuenow")).toBe("100");
  });

  it("fills whole cells and dithers the one where the load stops", () => {
    const { container } = render(<LoadMeter value={0.35} tone="ok" label="CPU" cells={10} />);
    const fills = [...container.querySelectorAll("[data-filled]")].map((cell) =>
      cell.getAttribute("data-filled"),
    );

    expect(fills.filter((fill) => fill === "true")).toHaveLength(3);
    expect(fills[3]).toBe("partial");
    expect(fills[4]).toBe("false");
  });
});

describe("StatusBadge", () => {
  it("says the state in words, not only in color", () => {
    render(<StatusBadge tone="saturated" label="Saturated" />);

    expect(screen.getByText("Saturated")).toBeDefined();
  });
});

describe("SegmentedTabs", () => {
  const tabs = [
    { id: "build", label: "Build" },
    { id: "simulate", label: "Simulate" },
    { id: "challenge", label: "Challenge" },
  ] as const;

  it("moves the selection with the arrow keys and wraps around", () => {
    const onSelect = vi.fn();
    render(
      <SegmentedTabs
        tabs={tabs}
        selectedId="build"
        onSelect={onSelect}
        label="Mode"
        idPrefix="mode"
        controlsId="workspace"
      />,
    );

    fireEvent.keyDown(screen.getByRole("tablist", { name: "Mode" }), { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith("challenge");
    fireEvent.keyDown(screen.getByRole("tablist", { name: "Mode" }), { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("simulate");
  });

  it("marks the selected tab and keeps only it in the tab order", () => {
    render(
      <SegmentedTabs
        tabs={tabs}
        selectedId="simulate"
        onSelect={vi.fn()}
        label="Mode"
        idPrefix="mode"
        controlsId="workspace"
      />,
    );

    const selected = screen.getByRole("tab", { name: "Simulate" });
    expect(selected.getAttribute("aria-selected")).toBe("true");
    expect(selected.getAttribute("tabindex")).toBe("0");
    expect(screen.getByRole("tab", { name: "Build" }).getAttribute("tabindex")).toBe("-1");
  });
});

describe("Popover", () => {
  it("opens under its button and closes with Escape, giving focus back", () => {
    render(<Popover label="Settings">{() => <p>Panel content</p>}</Popover>);
    const trigger = screen.getByRole("button", { name: "Settings" });

    fireEvent.click(trigger);
    expect(screen.getByText("Panel content")).toBeDefined();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Panel content")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes when an action inside it asks to", () => {
    render(
      <Popover label="Project">
        {(close) => (
          <button type="button" onClick={close}>
            Export
          </button>
        )}
      </Popover>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Project" }));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
  });
});
