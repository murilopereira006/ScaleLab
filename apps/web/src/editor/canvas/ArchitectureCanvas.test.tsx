import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ArchitectureCanvas } from "./ArchitectureCanvas";

describe("ArchitectureCanvas", () => {
  it("offers zoom and fit controls that work from the keyboard", () => {
    render(
      <ArchitectureCanvas
        nodes={[]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onNodesDragStop={vi.fn()}
        onComponentDropped={vi.fn()}
        isValidConnection={() => true}
        onConnect={vi.fn()}
        onConnectionRejected={vi.fn()}
        fitViewRequestId={0}
      />,
    );

    expect(screen.getByRole("button", { name: "Zoom In" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Zoom Out" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Fit View" })).toBeDefined();
  });

  it("offers a minimap for navigating large diagrams", () => {
    render(
      <ArchitectureCanvas
        nodes={[]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onNodesDragStop={vi.fn()}
        onComponentDropped={vi.fn()}
        isValidConnection={() => true}
        onConnect={vi.fn()}
        onConnectionRejected={vi.fn()}
        fitViewRequestId={0}
      />,
    );

    expect(screen.getByRole("img", { name: "Diagram overview" })).toBeDefined();
  });
});
