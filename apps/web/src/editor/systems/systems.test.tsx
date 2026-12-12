import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { SystemsPanel, type SystemRow } from "./SystemsPanel";

const rows: readonly SystemRow[] = [
  { id: "system-1", name: "Shop", memberCount: 3, selection: "all" },
  { id: "system-2", name: "Billing", memberCount: 1, selection: "some" },
  { id: "system-3", name: "Admin", memberCount: 0, selection: "none" },
];

function setup(
  overrides: Partial<Parameters<typeof SystemsPanel>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const handlers = {
    onAdd: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onToggle: vi.fn(),
  };
  renderWithLocale(
    <SystemsPanel
      systems={rows}
      selectedCount={2}
      defaultName="System 4"
      {...handlers}
      {...overrides}
    />,
    locale,
  );
  return handlers;
}

describe("systems panel", () => {
  it("adds a system under the name typed, or the suggested one", () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Add a system" }));
    expect(onAdd).toHaveBeenLastCalledWith("System 4");
    fireEvent.change(screen.getByRole("textbox", { name: "Name of the system" }), {
      target: { value: " Search " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add a system" }));
    expect(onAdd).toHaveBeenLastCalledWith("Search");
  });

  it("shows what the selection is in: all, some or none of it", () => {
    setup();
    const boxes = within(screen.getByRole("list", { name: "Systems" })).getAllByRole("checkbox");
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([true, false, false]);
    expect((boxes[1] as HTMLInputElement).indeterminate).toBe(true);
    expect((boxes[2] as HTMLInputElement).indeterminate).toBe(false);
  });

  it("puts the selection in a system and takes it out", () => {
    const { onToggle } = setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "Selected components belong to Admin" }));
    expect(onToggle).toHaveBeenLastCalledWith("system-3", true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Selected components belong to Shop" }));
    expect(onToggle).toHaveBeenLastCalledWith("system-1", false);
  });

  it("cannot put anything in a system while nothing is selected", () => {
    setup({ selectedCount: 0 });
    expect(screen.getByText(/Select components on the canvas/)).toBeTruthy();
    expect(
      screen
        .getByRole("checkbox", { name: "Selected components belong to Shop" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("renames and deletes a system, and counts its components", () => {
    const { onRename, onDelete } = setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Name of Shop" }), {
      target: { value: "Store" },
    });
    expect(onRename).toHaveBeenLastCalledWith("system-1", "Store");
    fireEvent.change(screen.getByRole("textbox", { name: "Name of Shop" }), {
      target: { value: "  " },
    });
    expect(onRename).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Delete Billing" }));
    expect(onDelete).toHaveBeenLastCalledWith("system-2");
    expect(screen.getByText("3 components")).toBeTruthy();
    expect(screen.getByText("1 component")).toBeTruthy();
  });

  it("explains itself when there are no systems", () => {
    setup({ systems: [] });
    expect(screen.getByText(/No systems yet/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByRole("button", { name: "Adicionar um sistema" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Sistemas" })).toBeTruthy();
    expect(screen.getByText("3 componentes")).toBeTruthy();
    expect(screen.getByText(/2 componentes selecionados/)).toBeTruthy();
  });
});
