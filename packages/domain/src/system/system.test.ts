import { describe, expect, it } from "vitest";
import { architectureSchema } from "../architecture";
import { systemSchema } from "./system";

describe("systemSchema", () => {
  it("parses a system with an optional description", () => {
    expect(systemSchema.safeParse({ id: "billing", name: "Billing" }).success).toBe(true);
  });

  it("rejects a system without a name", () => {
    expect(systemSchema.safeParse({ id: "billing", name: "" }).success).toBe(false);
  });
});

describe("logical systems in an architecture", () => {
  it("defaults to no systems and no tags", () => {
    const architecture = architectureSchema.parse({
      name: "Untagged",
      nodes: [{ id: "app", componentType: "application-server", name: "API", config: {} }],
      edges: [],
    });

    expect(architecture.systems).toEqual([]);
    expect(architecture.nodes[0]?.systemIds).toEqual([]);
  });

  it("lets one host serve several systems independently of nesting", () => {
    const architecture = architectureSchema.parse({
      name: "Shared host",
      systems: [
        { id: "shop", name: "Shop" },
        { id: "billing", name: "Billing" },
      ],
      nodes: [
        { id: "server", componentType: "physical-server", name: "Server", config: {} },
        {
          id: "shop-api",
          componentType: "application-server",
          name: "Shop API",
          config: {},
          hostId: "server",
          systemIds: ["shop"],
        },
        {
          id: "billing-api",
          componentType: "application-server",
          name: "Billing API",
          config: {},
          hostId: "server",
          systemIds: ["billing"],
        },
      ],
      edges: [],
    });

    const nodesOnHost = architecture.nodes.filter((node) => node.hostId === "server");
    expect(nodesOnHost.map((node) => node.systemIds)).toEqual([["shop"], ["billing"]]);
  });
});
