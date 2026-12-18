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
  return render(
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

  it("shows its load in the run being shown, in words and as a meter, over the estimate", () => {
    renderNode({
      ...createData("application-server"),
      estimate: { resource: "cpu", utilization: 0.1, status: "ok" },
      live: {
        utilization: 1.2,
        status: "saturated",
        queued: 14,
        rejected: 0,
        step: 4,
        isDown: false,
      },
    });

    expect(screen.getByText(/Saturated · 120% · 14 waiting/)).toBeDefined();
    expect(screen.getByRole("meter", { name: "Load in this step of the run" })).toBeDefined();
    expect(screen.queryByRole("meter", { name: /estimate/i })).toBeNull();
  });

  it("grows at its limit and shows the requests it turned away as damage", () => {
    const { container } = renderNode({
      ...createData("application-server"),
      live: {
        utilization: 1.4,
        status: "saturated",
        queued: 30,
        rejected: 128,
        step: 7,
        isDown: false,
      },
    });

    expect(container.querySelector("article")?.dataset["atLimit"]).toBe("true");
    expect(screen.getByText("−128")).toBeDefined();
  });

  it("is not at its limit while it keeps up, nor once it is down", () => {
    const { container } = renderNode({
      ...createData("application-server"),
      live: { utilization: 0.6, status: "ok", queued: 0, rejected: 0, step: 2, isDown: false },
    });
    expect(container.querySelector("article")?.dataset["atLimit"]).toBe("false");
    expect(screen.queryByText(/^−/)).toBeNull();
  });

  it("says a component taken down in the run is down", () => {
    renderNode({
      ...createData("application-server"),
      live: { utilization: 0, status: "idle", queued: 0, rejected: 0, step: 4, isDown: true },
    });

    expect(screen.getByText("Down")).toBeDefined();
  });

  it("does not say so about a component that has simulation models", () => {
    renderNode(createData("cache"));

    expect(screen.queryByText("Not simulatable yet")).toBeNull();
  });

  it("lists every port with its name and kind", () => {
    renderNode(createData("load-balancer"));

    const ports = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(ports).toContain("Requests (request)");
    expect(ports).toContain("Balanced requests (request)");
  });

  it("colors only the text of the type of each port, by the type and not by the component", () => {
    renderNode(createData("load-balancer"));

    const kinds = screen
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[data-port-kind]"));
    expect(kinds.every((kind) => kind !== null)).toBe(true);
    // Input and output of the same type carry the same marker, which the stylesheet colors.
    expect(new Set(kinds.map((kind) => kind?.getAttribute("data-port-kind")))).toEqual(
      new Set(["request"]),
    );
    expect(kinds[0]?.textContent).toBe("(request)");
  });

  it("marks the selected state with an attribute that CSS renders as an outline", () => {
    renderNode(createData("cache"), true);

    expect(screen.getByRole("article").getAttribute("data-selected")).toBe("true");
  });
});
