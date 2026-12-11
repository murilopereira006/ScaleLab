import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ComponentPaletteContainer } from "./ComponentPaletteContainer";

describe("ComponentPaletteContainer", () => {
  it("lists the eight MVP components, each marked as not simulatable yet", () => {
    render(<ComponentPaletteContainer />);

    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(screen.getAllByText(/Not simulatable yet/)).toHaveLength(8);
  });

  it("narrows the list while typing in the search field", () => {
    render(<ComponentPaletteContainer />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search components" }), {
      target: { value: "cache" },
    });

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("filters by category", () => {
    render(<ComponentPaletteContainer />);

    fireEvent.change(screen.getByRole("combobox", { name: "Category" }), {
      target: { value: "storage" },
    });

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("explains when nothing matches", () => {
    render(<ComponentPaletteContainer />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search components" }), {
      target: { value: "zzz" },
    });

    expect(screen.getByRole("status").textContent).toBe("No components match your search.");
  });
});
