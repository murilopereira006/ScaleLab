import type { ValidationError } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { projectDraftSchema, type ProjectDraft } from "../project-draft";
import { mapGraphToSimulationInput } from "./map-graph-to-simulation-input";

function createDraft(overrides: Record<string, unknown> = {}): ProjectDraft {
  return projectDraftSchema.parse({
    name: "Mapped",
    architecture: {
      name: "Mapped",
      nodes: [
        { id: "clients", componentType: "traffic-generator", name: "Clients", config: {} },
        {
          id: "server",
          componentType: "physical-server",
          name: "Server",
          config: {
            cpuCores: 8,
            memoryBytes: 1e10,
            diskCapacityBytes: 1e11,
            diskIops: 3000,
            networkBandwidthBitsPerSecond: 1e9,
          },
        },
        {
          id: "api",
          componentType: "application-server",
          name: "API",
          hostId: "server",
          resourceLimits: { cpuCores: 2 },
          config: {
            replicas: 2,
            coresPerReplica: 2,
            maxConcurrencyPerReplica: 50,
            maxQueueLengthPerReplica: 10,
          },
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
      ],
    },
    requestClasses: [
      { id: "read", name: "Read", clientTimeoutMs: 1000, steps: [{ nodeId: "api", cpuTimeMs: 5 }] },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 100 },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 9,
    interventions: [],
    layout: { nodePositions: {} },
    ...overrides,
  });
}

function issueCodesOf(draft: ProjectDraft): string[] {
  try {
    mapGraphToSimulationInput(draft);
  } catch (error) {
    return (error as ValidationError).issues.map((issue) => issue.code);
  }
  return [];
}

describe("mapGraphToSimulationInput", () => {
  it("turns the draft into a self-contained simulation input", () => {
    const input = mapGraphToSimulationInput(createDraft());

    expect(input.seed).toBe(9);
    expect(input.nodes.map((node) => [node.id, node.kind])).toEqual([
      ["clients", "traffic-generator"],
      ["server", "physical-server"],
      ["api", "application-server"],
    ]);
    expect(input.edges[0]).toMatchObject({ sourceNodeId: "clients", targetNodeId: "api" });
  });

  it("carries the nesting, the limits and the settings of each node", () => {
    const api = mapGraphToSimulationInput(createDraft()).nodes.find((node) => node.id === "api");

    expect(api).toMatchObject({
      kind: "application-server",
      hostId: "server",
      resourceLimits: { cpuCores: 2 },
      replicas: 2,
      maxConcurrencyPerReplica: 50,
    });
  });

  it("gives nodes outside a host a null host", () => {
    const clients = mapGraphToSimulationInput(createDraft()).nodes.find(
      (node) => node.id === "clients",
    );

    expect(clients?.hostId).toBeNull();
  });

  it("refuses a project without a workload", () => {
    expect(issueCodesOf(createDraft({ workload: null }))).toContain("NO_WORKLOAD");
  });

  it("reports a component without a simulation model", () => {
    const draft = createDraft({
      architecture: {
        name: "x",
        nodes: [{ id: "t", componentType: "teleporter", name: "T", config: {} }],
        edges: [],
      },
    });

    expect(issueCodesOf(draft)).toContain("UNSUPPORTED_COMPONENT");
  });

  it("locates a setting that the model rejects", () => {
    const draft = createDraft();
    const broken = {
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) =>
          node.id === "api" ? { ...node, config: { ...node.config, replicas: 0 } } : node,
        ),
      },
    };

    try {
      mapGraphToSimulationInput(broken);
      expect.unreachable("mapping should have failed");
    } catch (error) {
      const [issue] = (error as ValidationError).issues;
      expect(issue?.path.slice(0, 4)).toEqual(["nodes", 2, "config", "replicas"]);
    }
  });

  it("reports references that point nowhere", () => {
    const draft = createDraft({
      requestClasses: [
        {
          id: "read",
          name: "Read",
          clientTimeoutMs: 1000,
          steps: [{ nodeId: "ghost", cpuTimeMs: 5 }],
        },
      ],
    });

    expect(issueCodesOf(draft)).toContain("UNKNOWN_STEP_NODE");
  });

  it("does not mutate the draft", () => {
    const draft = createDraft();
    const snapshot = JSON.stringify(draft);

    mapGraphToSimulationInput(draft);

    expect(JSON.stringify(draft)).toBe(snapshot);
  });
});

describe("load balancer settings in the simulation input", () => {
  const balancerConfig = {
    strategy: "weighted",
    healthCheckEnabled: true,
    healthCheckDetectionMs: 400,
    healthCheckRecoveryMs: 900,
  };
  const connection = {
    protocol: "http",
    latencyMs: 1,
    timeoutMs: null,
    maxRetries: 0,
    retryBackoff: "none",
    retryBackoffBaseMs: 0,
    retryJitterRatio: 0,
    propagateDeadline: false,
  };

  function balancedDraft(config: Record<string, unknown>, weights: readonly number[]) {
    const base = createDraft();
    return createDraft({
      architecture: {
        ...base.architecture,
        nodes: [
          ...base.architecture.nodes,
          { id: "lb", componentType: "load-balancer", name: "Balancer", config },
        ],
        edges: [
          {
            id: "e-in",
            sourceNodeId: "clients",
            sourcePortId: "requests",
            targetNodeId: "lb",
            targetPortId: "requests",
          },
          {
            id: "e-out",
            sourceNodeId: "lb",
            sourcePortId: "balanced-requests",
            targetNodeId: "api",
            targetPortId: "requests",
            connection: { ...connection, replicaWeights: weights },
          },
        ],
      },
    });
  }

  it("carries the health check times of a balancer that has it on", () => {
    const input = mapGraphToSimulationInput(balancedDraft(balancerConfig, [3, 1]));
    const balancer = input.nodes.find((node) => node.id === "lb");

    expect(balancer).toMatchObject({
      kind: "load-balancer",
      strategy: "weighted",
      healthCheck: { detectionMs: 400, recoveryMs: 900 },
    });
  });

  it("carries no health check when it is off, whatever the times say", () => {
    const input = mapGraphToSimulationInput(
      balancedDraft({ ...balancerConfig, healthCheckEnabled: false }, []),
    );

    expect(input.nodes.find((node) => node.id === "lb")).toMatchObject({ healthCheck: null });
  });

  it("carries the weights on the connection from the balancer to its target", () => {
    const input = mapGraphToSimulationInput(balancedDraft(balancerConfig, [3, 1]));

    expect(input.edges.find((edge) => edge.id === "e-out")?.connection.replicaWeights).toEqual([
      3, 1,
    ]);
  });

  it("does not put the state of a replica anywhere in the input", () => {
    const text = JSON.stringify(mapGraphToSimulationInput(balancedDraft(balancerConfig, [3, 1])));

    expect(text).not.toMatch(/healthy|routable|unhealthy/i);
  });

  it("reports weights on a connection that does not leave a balancer", () => {
    const base = createDraft();
    const [edge] = base.architecture.edges;
    const draft = createDraft({
      architecture: {
        ...base.architecture,
        edges: [{ ...edge, connection: { ...connection, replicaWeights: [1, 2] } }],
      },
    });

    expect(issueCodesOf(draft)).toContain("REPLICA_WEIGHTS_WITHOUT_BALANCER");
  });
});
