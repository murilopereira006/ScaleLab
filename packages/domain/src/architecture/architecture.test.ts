import { describe, expect, it } from "vitest";
import { architectureSchema, nodeIdSchema, portSchema } from "./index";

const validArchitecture = {
  name: "Simple monolith",
  nodes: [
    { id: "generator", componentType: "traffic-generator", name: "Clients", config: {} },
    { id: "app", componentType: "application-server", name: "API", config: { replicas: 2 } },
  ],
  edges: [
    {
      id: "generator-to-app",
      sourceNodeId: "generator",
      sourcePortId: "requests",
      targetNodeId: "app",
      targetPortId: "requests",
    },
  ],
};

describe("architectureSchema", () => {
  it("parses a valid architecture", () => {
    const result = architectureSchema.safeParse(validArchitecture);

    expect(result.success).toBe(true);
  });

  it("rejects an architecture without a name", () => {
    const result = architectureSchema.safeParse({ ...validArchitecture, name: "" });

    expect(result.success).toBe(false);
  });

  it("returns a frozen result so entities stay immutable", () => {
    const parsed = architectureSchema.parse(validArchitecture);

    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.nodes)).toBe(true);
  });
});

describe("identifiers", () => {
  it.each(["", " space", "with/slash", "a".repeat(129)])("rejects %j", (invalidId) => {
    expect(nodeIdSchema.safeParse(invalidId).success).toBe(false);
  });

  it.each(["app", "app-1", "db_primary", "A1"])("accepts %j", (validId) => {
    expect(nodeIdSchema.safeParse(validId).success).toBe(true);
  });
});

describe("portSchema", () => {
  it("rejects an unknown port kind", () => {
    const result = portSchema.safeParse({
      id: "requests",
      name: "Requests",
      direction: "input",
      kind: "carrier-pigeon",
    });

    expect(result.success).toBe(false);
  });
});
