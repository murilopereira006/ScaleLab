import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./ThemeToggle";

describe("ThemeToggle", () => {
  it("shows the current preference in a labelled control", () => {
    render(<ThemeToggle preference="dark" onPreferenceChange={vi.fn()} />);

    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Theme" });

    expect(select.value).toBe("dark");
  });

  it("offers system, light and dark options", () => {
    render(<ThemeToggle preference="system" onPreferenceChange={vi.fn()} />);

    const options = screen.getAllByRole("option").map((option) => option.textContent);

    expect(options).toEqual(["System", "Light", "Dark"]);
  });

  it("reports the selected preference", () => {
    const onPreferenceChange = vi.fn();
    render(<ThemeToggle preference="system" onPreferenceChange={onPreferenceChange} />);

    fireEvent.change(screen.getByRole("combobox", { name: "Theme" }), {
      target: { value: "light" },
    });

    expect(onPreferenceChange).toHaveBeenCalledWith("light");
  });
});
