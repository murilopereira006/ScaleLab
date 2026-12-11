import { ReactFlowProvider } from "@xyflow/react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { componentRegistry } from "../component-registry";
import { ComponentNode } from "./ComponentNode";
import type { ComponentNodeData } from "./component-node.types";

function createData(typeName: string): ComponentNodeData {
  const type = componentRegistry.list().find((definition) => definition.type === typeName);
  if (type === undefined) {
    throw new Error(`Unknown component ${typeName}`);
  }
  return {
    name: "My node",
    componentType: type.type,
    typeLabel: type.displayName,
    category: type.category,
    isSimulatable: type.isSimulatable,
    ports: type.ports,
  };
}

function renderNode(data: ComponentNodeData, isSelected = false) {
  render(
    <ReactFlowProvider>
      <ComponentNode data={data} isSelected={isSelected} />
    </ReactFlowProvider>,
  );
}

describe("ComponentNode", () => {
  it.each(componentRegistry.list().map((definition) => definition.type))(
    "renders %s with an accessible name and its category as text",
    (typeName) => {
      renderNode(createData(typeName));

      expect(screen.getByRole("article", { name: /My node/ })).toBeDefined();
      expect(screen.getByText(/·/).textContent).toMatch(
        /Traffic|Compute|Networking|Storage|Messaging|Infrastructure/,
      );
    },
  );

  it("states in text that a component cannot be simulated yet, when it cannot", () => {
    renderNode({ ...createData("cache"), isSimulatable: false });

    expect(screen.getByText("Not simulatable yet")).toBeDefined();
  });

  it("does not say so about a component that has simulation models", () => {
    renderNode(createData("cache"));

    expect(screen.queryByText("Not simulatable yet")).toBeNull();
  });

  it("lists every port with its name and kind", () => {
    renderNode(createData("load-balancer"));

    expect(screen.getByText("Requests (request)")).toBeDefined();
    expect(screen.getByText("Balanced requests (request)")).toBeDefined();
  });

  it("marks the selected state with an attribute that CSS renders as an outline", () => {
    renderNode(createData("cache"), true);

    expect(screen.getByRole("article").getAttribute("data-selected")).toBe("true");
  });
});
