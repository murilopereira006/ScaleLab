import { ValidationError, type SloSpec } from "@scalelab/domain";
import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it, vi } from "vitest";
import type { GraphPatch } from "../graph-patch";
import { projectDraftSchema, type ProjectDraft } from "../project-draft";
import { runBeforeAfterExperiment, type RunSummary } from "./before-after";

const draft: ProjectDraft = projectDraftSchema.parse({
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
          maxConcurrencyPerReplica: 10,
          maxQueueLengthPerReplica: 5,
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
    durationMs: 10_000,
    classMix: [{ requestClassId: "read", weight: 1 }],
    arrivalModel: "poisson",
  },
  seed: 42,
  interventions: [],
  layout: { nodePositions: {} },
});

const scaleTo = (replicas: number): GraphPatch => ({
  id: "scale",
  label: "Scale the API",
  operations: [{ op: "update-node-config", nodeId: "api", config: { replicas } }],
});

/** A stand-in engine: the more replicas, the faster and the fewer errors. A pure function of the input. */
function fakeRun(input: SimulationInput): RunSummary {
  const api = input.nodes.find((node) => node.id === "api");
  const replicas = api?.kind === "application-server" ? api.replicas : 1;
  return {
    arrivedRequests: 1000,
    successfulRequests: 1000 - Math.round(400 / replicas),
    meanLatencyMs: 200 / replicas,
    p95LatencyMs: 800 / replicas,
    p99LatencyMs: null,
    percentiles: "unavailable",
    maxUtilization: 1.2 / replicas,
  };
}

describe("before and after experiment", () => {
  it("runs the project and the project with the patch under the same seed and workload", async () => {
    const run = vi.fn(fakeRun);
    const result = await runBeforeAfterExperiment(draft, scaleTo(4), { run });

    expect(run).toHaveBeenCalledTimes(2);
    const [first, second] = run.mock.calls.map(([input]) => input);
    expect(first?.seed).toBe(42);
    expect(second?.seed).toBe(42);
    expect(second?.workload).toEqual(first?.workload);
    expect(result.seed).toBe(42);
    expect(result.before.draft).toBe(draft);
    expect(
      result.after.draft.architecture.nodes.find((node) => node.id === "api")?.config["replicas"],
    ).toBe(4);
  });

  it("compares latency, errors and utilization, and says which way each went", async () => {
    const result = await runBeforeAfterExperiment(draft, scaleTo(4), { run: fakeRun });
    const of = (metric: string) => result.comparisons.find((entry) => entry.metric === metric);

    expect(of("latency-mean-ms")).toMatchObject({ before: 200, after: 50, verdict: "better" });
    expect(of("latency-mean-ms")?.relativeChange).toBeCloseTo(-0.75, 9);
    expect(of("error-ratio")?.verdict).toBe("better");
    expect(of("error-ratio")?.before).toBeCloseTo(0.4, 9);
    expect(of("error-ratio")?.after).toBeCloseTo(0.1, 9);
    expect(of("success-ratio")?.verdict).toBe("better");
    expect(of("max-utilization")?.verdict).toBe("better");
    // Not measured: unknown, never a guess.
    expect(of("latency-p99-ms")).toMatchObject({ before: null, after: null, verdict: "unknown" });
  });

  it("calls a worse result worse, and a change within the tolerance the same", async () => {
    const withLatency = (latencyOf: (replicas: number) => number) => (input: SimulationInput) => {
      const api = input.nodes.find((node) => node.id === "api");
      const replicas = api?.kind === "application-server" ? api.replicas : 1;
      return { ...fakeRun(input), meanLatencyMs: latencyOf(replicas) };
    };
    const verdict = async (latencyOf: (replicas: number) => number) =>
      (
        await runBeforeAfterExperiment(draft, scaleTo(2), { run: withLatency(latencyOf) })
      ).comparisons.find((entry) => entry.metric === "latency-mean-ms")?.verdict;

    expect(await verdict((replicas) => replicas * 100)).toBe("worse");
    expect(await verdict(() => 100)).toBe("same");
    expect(await verdict((replicas) => (replicas === 1 ? 100 : 100.5))).toBe("same");
    expect(await verdict((replicas) => (replicas === 1 ? 100 : 98))).toBe("better");
  });

  it("includes the cost, and the cost of each million requests, when it is given", async () => {
    const result = await runBeforeAfterExperiment(draft, scaleTo(4), {
      run: fakeRun,
      cost: (project, run) => {
        const api = project.architecture.nodes.find((node) => node.id === "api");
        const replicas = Number(api?.config["replicas"] ?? 1);
        const period = replicas * 100;
        return {
          period,
          currency: "USD",
          perMillionSuccessfulRequests: (period / run.successfulRequests) * 1e6,
        };
      },
    });
    const of = (metric: string) => result.comparisons.find((entry) => entry.metric === metric);

    expect(of("cost-period")).toMatchObject({ before: 100, after: 400, verdict: "worse" });
    // The cost per success moved the other way: 600 vs 900 successes for 100 vs 400 is not the same story.
    expect(of("cost-per-million-requests")?.before).toBeCloseTo((100 / 600) * 1e6, 6);
  });

  it("evaluates the objectives before and after", async () => {
    const objectives: SloSpec = {
      kind: "all",
      id: "slo",
      name: "Service",
      parts: [
        { kind: "objective", id: "p95", name: "Fast", metric: "latency-p95-ms", target: 300 },
        { kind: "objective", id: "ok", name: "Reliable", metric: "availability", target: 0.9 },
      ],
    };
    const result = await runBeforeAfterExperiment(draft, scaleTo(4), { run: fakeRun, objectives });

    expect(result.before.objectives?.status).toBe("violated");
    expect(result.after.objectives?.status).toBe("met");
  });

  it("is the same experiment every time", async () => {
    const first = await runBeforeAfterExperiment(draft, scaleTo(3), { run: fakeRun });
    const second = await runBeforeAfterExperiment(draft, scaleTo(3), { run: fakeRun });
    expect(second.comparisons).toEqual(first.comparisons);
  });

  it("does not run anything when the patch does not fit the project", async () => {
    const run = vi.fn(fakeRun);
    await expect(
      runBeforeAfterExperiment(
        draft,
        {
          id: "x",
          label: "x",
          operations: [{ op: "update-node-config", nodeId: "ghost", config: {} }],
        },
        { run },
      ),
    ).rejects.toThrow(ValidationError);
    expect(run).not.toHaveBeenCalled();
  });
});
