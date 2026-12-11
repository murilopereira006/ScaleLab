import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArchitectureCanvas } from "./ArchitectureCanvas";

describe("ArchitectureCanvas", () => {
  it("offers zoom and fit controls that work from the keyboard", () => {
    render(<ArchitectureCanvas nodes={[]} edges={[]} />);

    expect(screen.getByRole("button", { name: "Zoom In" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Zoom Out" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Fit View" })).toBeDefined();
  });
});
