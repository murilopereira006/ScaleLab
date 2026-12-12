import { architectureSchema } from "@scalelab/domain";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { layoutContext } from "./c4-layout";
import { buildContextModel } from "./c4-model";
import { ContextView } from "./ContextView";
import { ContainersView } from "./ContainersView";
import { C4ViewContainer } from "./C4ViewContainer";
import { buildContainersModel } from "./c4-model";
import { layoutContainers } from "./c4-layout";
import { createEmptyProjectDraft } from "@scalelab/application";
import { fireEvent } from "@testing-library/react";
import { useDocumentStore } from "../state/document-store";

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
    const drawing = screen.getByRole("group", {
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

describe("containers view", () => {
  const nameOfType = (type: string) => type.toUpperCase();

  it("draws every component once, inside the boundary of its system, with the clients outside", () => {
    const model = buildContainersModel(architecture, null);
    expect(
      model.boundaries.map((boundary) => [boundary.id, boundary.containers.map((c) => c.id)]),
    ).toEqual([
      ["shop", ["web"]],
      ["unassigned", ["odd"]],
    ]);
    expect(model.outside.map((element) => element.id)).toEqual(["users"]);
    expect(model.relationships).toEqual([
      { sourceId: "users", targetId: "web", connectionCount: 1 },
    ]);

    const layout = layoutContainers(model);
    const boundary = (id: string) => layout.boundaries.find((entry) => entry.id === id);
    const box = (id: string) => layout.boxes.find((entry) => entry.id === id);
    const shop = boundary("shop");
    const web = box("web");
    expect(shop).toBeDefined();
    expect(web?.x).toBeGreaterThan(shop?.x ?? Infinity);
    expect(web?.y).toBeGreaterThan(shop?.y ?? Infinity);
    expect((web?.x ?? 0) + 200).toBeLessThanOrEqual((shop?.x ?? 0) + (shop?.width ?? 0));
    expect(box("users")?.x).toBeLessThan(shop?.x ?? 0);
  });

  it("zooms on one system and keeps the others as boxes", () => {
    const two = architectureSchema.parse({
      name: "Two",
      systems: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
      nodes: [
        { id: "x", componentType: "cache", name: "X", config: {}, systemIds: ["a"] },
        { id: "y", componentType: "cache", name: "Y", config: {}, systemIds: ["b"] },
      ],
      edges: [
        { id: "e", sourceNodeId: "x", sourcePortId: "out", targetNodeId: "y", targetPortId: "in" },
      ],
    });
    const zoomed = buildContainersModel(two, "a");
    expect(zoomed.boundaries.map((boundary) => boundary.id)).toEqual(["a"]);
    expect(zoomed.outside.map((element) => element.id)).toEqual(["b"]);
    expect(zoomed.relationships).toEqual([{ sourceId: "x", targetId: "b", connectionCount: 1 }]);
  });

  it("draws a component of several systems once and says where else it is", () => {
    const shared = architectureSchema.parse({
      name: "Shared",
      systems: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
      nodes: [
        { id: "db", componentType: "sql-database", name: "DB", config: {}, systemIds: ["a", "b"] },
      ],
      edges: [],
    });
    const model = buildContainersModel(shared, null);
    expect(model.boundaries[0]?.containers.map((c) => [c.id, c.alsoIn])).toEqual([["db", ["B"]]]);
    expect(model.boundaries[1]?.containers).toEqual([]);
  });

  it("writes the type of each container and what depends on what", () => {
    renderWithLocale(
      <ContainersView model={buildContainersModel(architecture, null)} nameOfType={nameOfType} />,
      "en",
    );
    expect(screen.getByText("[Container: APPLICATION-SERVER]")).toBeTruthy();
    expect(screen.getByText("Users depends on Web (1 connection)")).toBeTruthy();
  });
});

describe("semantic zoom", () => {
  it("goes from the context to the containers of a system, and back", () => {
    useDocumentStore.setState({
      draft: { ...createEmptyProjectDraft("Shop"), architecture },
    });
    renderWithLocale(<C4ViewContainer />, "en");
    expect(screen.getByRole("group", { name: /C4 context diagram/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open the containers of Shop" }));
    expect(screen.getByRole("group", { name: /C4 containers diagram/ })).toBeTruthy();
    expect(screen.getByText("Zoomed on Shop")).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Containers" }).checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Show every system" }));
    expect(screen.queryByText("Zoomed on Shop")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Context" }));
    expect(screen.getByRole("group", { name: /C4 context diagram/ })).toBeTruthy();
  });

  it("opens a system from the keyboard", () => {
    useDocumentStore.setState({
      draft: { ...createEmptyProjectDraft("Shop"), architecture },
    });
    renderWithLocale(<C4ViewContainer />, "en");
    const system = screen.getByRole("button", { name: "Open the containers of Shop" });
    expect(system.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(system, { key: "Enter" });
    expect(screen.getByText("Zoomed on Shop")).toBeTruthy();
  });
});
