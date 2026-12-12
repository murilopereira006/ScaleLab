import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { diagnose } from "@scalelab/advisor";
import {
  mapGraphToSimulationInput,
  projectDraftSchema,
  type ProjectDraft,
} from "@scalelab/application";
import { createDefaultEdgeConnection } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { buildDiagnosisContext } from "./advisor-context";

function project(rate: number): ProjectDraft {
  return projectDraftSchema.parse({
    name: "P",
    architecture: {
      name: "P",
      nodes: [
        { id: "clients", componentType: "traffic-generator", name: "Clients", config: {} },
        {
          id: "api",
          componentType: "application-server",
          name: "API",
          config: {
            replicas: 1,
            coresPerReplica: 2,
            maxConcurrencyPerReplica: 50,
            maxQueueLengthPerReplica: 20,
          },
        },
        {
          id: "db",
          componentType: "sql-database",
          name: "DB",
          config: { maxConnections: 20, cpuCores: 2, diskIops: 100_000, storageBytes: 1e10 },
        },
      ],
      edges: [
        {
          id: "e1",
          sourceNodeId: "clients",
          sourcePortId: "requests",
          targetNodeId: "api",
          targetPortId: "requests",
        },
        {
          id: "e2",
          sourceNodeId: "api",
          sourcePortId: "queries",
          targetNodeId: "db",
          targetPortId: "queries",
          connection: {
            ...createDefaultEdgeConnection("sql"),
            maxRetries: 3,
            retryBackoff: "none",
          },
        },
      ],
    },
    requestClasses: [
      {
        id: "read",
        name: "Read",
        clientTimeoutMs: 1000,
        steps: [
          { nodeId: "api", cpuTimeMs: 10 },
          { nodeId: "db", cpuTimeMs: 8, queryType: "point-read" },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 10_000,
      classMix: [{ requestClassId: "read", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
    interventions: [
      { id: "f", atVirtualTimeMs: 5000, action: { kind: "fail-node", nodeId: "api" } },
    ],
    layout: { nodePositions: {} },
  });
}

describe("what the advisor is told about a project", () => {
  const draft = project(220);
  const input = mapGraphToSimulationInput(draft);
  const analysis = analyzeArchitecture(input);
  const context = buildDiagnosisContext(draft, input, analysis, {
    total: 100,
    byComponent: [{ componentId: "api", amount: 60 }],
  });

  it("carries each component with its replicas, load, resources and cost", () => {
    const api = context.nodes.find((node) => node.id === "api");
    expect(api).toMatchObject({ kind: "application-server", replicas: 1, cost: 60 });
    expect(api?.resources.some((resource) => resource.resource === "cpu")).toBe(true);
    expect(api?.arrivalRatePerSecond).toBeCloseTo(220, 6);
    expect(context.nodes.find((node) => node.id === "clients")?.replicas).toBeNull();
    expect(context.nodes.find((node) => node.id === "db")?.cost).toBeNull();
    expect(context.totalCost).toBe(100);
  });

  it("reads the share of queries that are reads, and the connections of the database", () => {
    expect(context.databases).toEqual([expect.objectContaining({ nodeId: "db", readShare: 1 })]);
  });

  it("carries the connections with their retries, and the failures of the scenario", () => {
    expect(context.edges.find((edge) => edge.id === "e2")).toMatchObject({
      from: "api",
      to: "db",
      maxRetries: 3,
      retryBackoff: "none",
    });
    expect(context.failedNodeIds).toEqual(["api"]);
  });

  it("gives the rules enough to find what is wrong with an overloaded project", () => {
    // 220 requests a second: the 10 ms of the API fill its 2 cores and the 8 ms of the database are 88% of its 2.
    const found = diagnose(context).map((entry) => entry.rule);
    expect(found).toContain("high-cpu");
    expect(found).toContain("single-point-of-failure");
    expect(found).toContain("read-heavy-database");
  });

  it("says nothing is wrong with a project with room to spare", () => {
    const calm = project(10);
    const calmInput = mapGraphToSimulationInput(calm);
    const quiet = buildDiagnosisContext(
      { ...calm, interventions: [] },
      calmInput,
      analyzeArchitecture(calmInput),
      null,
    );
    expect(diagnose(quiet)).toEqual([]);
  });
});
