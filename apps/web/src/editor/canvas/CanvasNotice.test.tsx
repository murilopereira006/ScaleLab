import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CanvasNotice } from "./CanvasNotice";

describe("CanvasNotice", () => {
  it("announces the reason as an alert", () => {
    render(<CanvasNotice message="Ports differ in kind." onDismiss={vi.fn()} />);

    expect(screen.getByRole("alert").textContent).toContain("Ports differ in kind.");
  });

  it("can be dismissed", () => {
    const onDismiss = vi.fn();
    render(<CanvasNotice message="x" onDismiss={onDismiss} />);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
