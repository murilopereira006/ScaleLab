import { architectureSchema } from "@scalelab/domain";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { layoutContext } from "./c4-layout";
import { buildContextModel } from "./c4-model";
import { ContextView } from "./ContextView";

const architecture = architectureSchema.parse({
  name: "Shop",
  systems: [{ id: "shop", name: "Shop" }],
  nodes: [
    { id: "users", componentType: "traffic-generator", name: "Users", config: {}, systemIds: [] },
    {
      id: "web",
      componentType: "application-server",
      name: "Web",
      config: {},
      systemIds: ["shop"],
    },
    { id: "odd", componentType: "cache", name: "Odd", config: {}, systemIds: [] },
  ],
  edges: [
    {
      id: "e1",
      sourceNodeId: "users",
      sourcePortId: "out",
      targetNodeId: "web",
      targetPortId: "in",
    },
  ],
});

describe("context view", () => {
  it("places every element once and the callers to the left of what they call", () => {
    const model = buildContextModel(architecture);
    const layout = layoutContext(model);
    expect(layout.boxes.map((box) => box.id).sort()).toEqual(["shop", "unassigned", "users"]);
    const x = (id: string) => layout.boxes.find((box) => box.id === id)?.x ?? 0;
    expect(x("users")).toBeLessThan(x("shop"));
    expect(layoutContext(model)).toEqual(layout);
  });

  it("writes out every element and relationship, and does not rely on the drawing", () => {
    renderWithLocale(<ContextView model={buildContextModel(architecture)} />, "en");
    const drawing = screen.getByRole("img", {
      name: "C4 context diagram: people, systems and their dependencies",
    });
    expect(within(drawing).getByText("[Software system]")).toBeTruthy();
    expect(within(drawing).getByText("[Person or client]")).toBeTruthy();
    expect(within(drawing).getByText("Unassigned components")).toBeTruthy();
    expect(screen.getByText("Users depends on Shop (1 connection)")).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(<ContextView model={buildContextModel(architecture)} />, "pt-BR");
    expect(screen.getByText("Users depende de Shop (1 conexão)")).toBeTruthy();
    expect(screen.getByText("Relações")).toBeTruthy();
  });

  it("says so when there is nothing to draw", () => {
    renderWithLocale(
      <ContextView
        model={buildContextModel(architectureSchema.parse({ name: "x", nodes: [], edges: [] }))}
      />,
      "en",
    );
    expect(screen.getByText(/Nothing to draw yet/)).toBeTruthy();
  });
});
