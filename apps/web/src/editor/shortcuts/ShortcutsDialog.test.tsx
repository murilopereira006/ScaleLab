import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { SHORTCUTS, describeKeys } from "./shortcut-catalog";
import { ShortcutsDialog } from "./ShortcutsDialog";

describe("shortcuts dialog", () => {
  it("lists every shortcut with its keys and what it does, and closes", () => {
    const onClose = vi.fn();
    renderWithLocale(<ShortcutsDialog onClose={onClose} />, "en");
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts", hidden: true })).toBeTruthy();
    for (const shortcut of SHORTCUTS) {
      expect(screen.getByText(describeKeys(shortcut.keys, false), { exact: true })).toBeTruthy();
    }
    expect(screen.getByText("Duplicate the selected components")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close", hidden: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(<ShortcutsDialog onClose={vi.fn()} />, "pt-BR");
    expect(screen.getByText("Duplicar os componentes selecionados")).toBeTruthy();
  });

  it("shows the command key on a Mac", () => {
    expect(describeKeys(["Ctrl", "Z"], true)).toBe("⌘ + Z");
    expect(describeKeys(["Ctrl", "Z"], false)).toBe("Ctrl + Z");
  });
});
