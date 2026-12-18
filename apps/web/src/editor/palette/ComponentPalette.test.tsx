import { fireEvent, render, screen } from "@testing-library/react";
import { createEmptyProjectDraft } from "@scalelab/application";
import { beforeEach, describe, expect, it } from "vitest";
import { useDocumentStore } from "../state/document-store";
import { ComponentPaletteContainer } from "./ComponentPaletteContainer";

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft() });
});

describe("ComponentPaletteContainer", () => {
  it("adds a component to the document from the keyboard accessible button", () => {
    render(<ComponentPaletteContainer />);

    fireEvent.click(screen.getByRole("button", { name: "Add Cache to the canvas" }));

    const { nodes } = useDocumentStore.getState().draft.architecture;
    expect(nodes.map((node) => node.componentType)).toEqual(["cache"]);
  });

  it("marks palette items as draggable", () => {
    render(<ComponentPaletteContainer />);

    expect(screen.getAllByRole("listitem")[0]?.getAttribute("draggable")).toBe("true");
  });

  it("lists the eight MVP components, each saying which engines simulate it", () => {
    render(<ComponentPaletteContainer />);

    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(screen.queryByText(/Not simulatable yet/)).toBeNull();
    const titles = screen.getAllByRole("listitem").map((item) => item.getAttribute("title"));
    expect(
      titles.filter((title) =>
        title?.includes("Simulated by: analytical engine and discrete-event engine"),
      ),
    ).toHaveLength(8);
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
