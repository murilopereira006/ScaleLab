import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabs } from "./Tabs";

const TABS = [
  { id: "one", label: "One" },
  { id: "two", label: "Two" },
  { id: "three", label: "Three" },
];

function Harness() {
  const [selected, setSelected] = useState("one");
  return (
    <Tabs tabs={TABS} selectedTabId={selected} onSelectTab={setSelected} label="Sections">
      <p>Content of {selected}</p>
    </Tabs>
  );
}

describe("Tabs", () => {
  it("marks the selected tab and shows its panel", () => {
    render(<Harness />);

    expect(screen.getByRole("tab", { name: "One" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("Content of one");
  });

  it("selects a tab on click", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("tab", { name: "Two" }));

    expect(screen.getByRole("tabpanel").textContent).toBe("Content of two");
  });

  it("moves with the arrow keys, wrapping around", () => {
    render(<Harness />);
    const tablist = screen.getByRole("tablist", { name: "Sections" });

    fireEvent.keyDown(tablist, { key: "ArrowLeft" });
    expect(screen.getByRole("tabpanel").textContent).toBe("Content of three");

    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel").textContent).toBe("Content of one");
  });

  it("jumps to the ends with Home and End", () => {
    render(<Harness />);
    const tablist = screen.getByRole("tablist");

    fireEvent.keyDown(tablist, { key: "End" });
    expect(screen.getByRole("tabpanel").textContent).toBe("Content of three");

    fireEvent.keyDown(tablist, { key: "Home" });
    expect(screen.getByRole("tabpanel").textContent).toBe("Content of one");
  });

  it("only the selected tab is reachable with Tab", () => {
    render(<Harness />);

    expect(screen.getByRole("tab", { name: "Two" }).getAttribute("tabindex")).toBe("-1");
  });
});
