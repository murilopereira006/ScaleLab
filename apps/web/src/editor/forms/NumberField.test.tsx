import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NumberField } from "./NumberField";

describe("NumberField", () => {
  it("shows the label with its unit", () => {
    render(<NumberField label="CPU time" unit="ms" value={5} onCommit={vi.fn()} />);

    expect(screen.getByRole("textbox", { name: "CPU time (ms)" })).toBeDefined();
  });

  it("commits valid numbers", () => {
    const onCommit = vi.fn();
    render(<NumberField label="CPU time" value={5} onCommit={onCommit} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "7.5" } });

    expect(onCommit).toHaveBeenCalledWith(7.5);
  });

  it.each(["", "abc"])("does not commit %j and explains why", (text) => {
    const onCommit = vi.fn();
    render(<NumberField label="CPU time" value={5} onCommit={onCommit} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });

    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a number.")).toBeDefined();
  });

  it("enforces an exclusive minimum", () => {
    const onCommit = vi.fn();
    render(
      <NumberField label="Timeout" value={5} minimum={0} isMinimumExclusive onCommit={onCommit} />,
    );

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0" } });

    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText("Must be greater than 0.")).toBeDefined();
  });

  it("enforces whole numbers", () => {
    const onCommit = vi.fn();
    render(<NumberField label="Seed" value={1} isInteger onCommit={onCommit} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "1.5" } });

    expect(screen.getByText("Enter a whole number.")).toBeDefined();
  });

  it("returns to the stored value when the field loses focus", () => {
    render(<NumberField label="CPU time" value={5} onCommit={vi.fn()} />);
    const input = screen.getByRole<HTMLInputElement>("textbox");

    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.blur(input);

    expect(input.value).toBe("5");
  });
});
