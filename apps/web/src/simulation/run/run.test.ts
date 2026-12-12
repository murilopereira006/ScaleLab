import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { runHybridSimulation } from "@scalelab/hybrid-engine";
import { handleRunRequest } from "./handle-run-request";
import { summarizeRun } from "./summarize-run";
import { RunClient, RunFailedError, RunIncompleteError, type RunWorkerLike } from "./run-client";
import type { RunRequest, RunResponse } from "./run-protocol";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 0,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;

function input(rate: number, cores = 8): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: cores,
        maxConcurrencyPerReplica: 100,
        maxQueueLengthPerReplica: 100,
      },
    ],
    edges: [{ id: "e", sourceNodeId: "client", targetNodeId: "api", connection }],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 1000,
        steps: [{ nodeId: "api" as never, cpuTimeMs: 10, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 5000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 7,
  };
}

describe("running a simulation for its summary", () => {
  it("summarizes the requests, the latency and the utilization of a run", () => {
    const response = handleRunRequest({ type: "run", requestId: 1, input: input(100) });
    expect(response.type).toBe("summary");
    if (response.type !== "summary") {
      return;
    }
    expect(response.summary.arrivedRequests).toBeCloseTo(500, 6);
    expect(response.summary.successfulRequests).toBeGreaterThan(450);
    expect(response.summary.meanLatencyMs).toBeGreaterThanOrEqual(10);
    // 100 requests/s of 10 ms on 8 cores.
    expect(response.summary.maxUtilization).toBeCloseTo((100 * 0.01) / 8, 3);
  });

  it("gives the same summary for the same input, and a different one for a different load", () => {
    const run = (rate: number) =>
      handleRunRequest({ type: "run", requestId: 1, input: input(rate) });
    expect(run(100)).toEqual(run(100));
    expect(run(100)).not.toEqual(run(200));
  });

  it("reports an input the engine refuses, instead of throwing", () => {
    const broken = { ...input(10), edges: [] } as SimulationInput;
    const bad = {
      ...broken,
      requestClasses: [{ ...broken.requestClasses[0], steps: [{ nodeId: "ghost" }] }],
    } as unknown as SimulationInput;
    expect(handleRunRequest({ type: "run", requestId: 4, input: bad })).toMatchObject({
      type: "error",
      requestId: 4,
    });
  });
});

class FakeWorker implements RunWorkerLike {
  readonly sent: RunRequest[] = [];
  terminated = false;
  private messageListeners: ((event: { data: RunResponse }) => void)[] = [];
  private errorListeners: ((event: { message?: string }) => void)[] = [];
  postMessage(message: RunRequest): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  addEventListener(type: "message", listener: (event: { data: RunResponse }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
  addEventListener(type: "message" | "error", listener: never): void {
    if (type === "message") {
      this.messageListeners.push(listener);
    } else {
      this.errorListeners.push(listener);
    }
  }
  reply(response: RunResponse): void {
    this.messageListeners.forEach((listener) => {
      listener({ data: response });
    });
  }
  fail(message: string): void {
    this.errorListeners.forEach((listener) => {
      listener({ message });
    });
  }
}

describe("the run client", () => {
  const summary = {
    arrivedRequests: 10,
    successfulRequests: 9,
    meanLatencyMs: 5,
    p95LatencyMs: null,
    p99LatencyMs: null,
    percentiles: "unavailable" as const,
    maxUtilization: 0.5,
  };

  it("sends the input to a worker of its own, resolves with the summary and ends the worker", async () => {
    const worker = new FakeWorker();
    const client = new RunClient(() => worker);
    const promise = client.run(input(10));
    worker.reply({ type: "summary", requestId: worker.sent[0]?.requestId ?? -1, summary });

    await expect(promise).resolves.toEqual(summary);
    expect(worker.terminated).toBe(true);
  });

  it("tells a run stopped by a limit of the engine from one that failed", async () => {
    const stopped = new FakeWorker();
    const first = new RunClient(() => stopped).run(input(10));
    stopped.reply({
      type: "error",
      requestId: stopped.sent[0]?.requestId ?? -1,
      failure: { kind: "execution", message: "Too many events.", issues: [] },
    });
    await expect(first).rejects.toBeInstanceOf(RunIncompleteError);

    const failed = new FakeWorker();
    const second = new RunClient(() => failed).run(input(10));
    failed.reply({
      type: "error",
      requestId: failed.sent[0]?.requestId ?? -1,
      failure: { kind: "unexpected", message: "Boom.", issues: [] },
    });
    const error: unknown = await second.catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(RunFailedError);
    expect(error).not.toBeInstanceOf(RunIncompleteError);
  });

  it("ends the worker when a run is cancelled, so that nothing is left running", async () => {
    const worker = new FakeWorker();
    const client = new RunClient(() => worker);
    const promise = client.run(input(10));
    client.cancel();
    await expect(promise).rejects.toThrow("cancelled");
    expect(worker.terminated).toBe(true);
  });

  it("asks the worker to simulate every request only when told to", () => {
    const plain = new FakeWorker();
    void new RunClient(() => plain).run(input(10)).catch(() => undefined);
    expect(plain.sent[0]).not.toHaveProperty("everyRequest");

    const strict = new FakeWorker();
    void new RunClient(() => strict).run(input(10), { everyRequest: true }).catch(() => undefined);
    expect(strict.sent[0]).toMatchObject({ everyRequest: true });
  });

  it("rejects with the reason when the engine refuses, or the worker fails", async () => {
    const refusing = new FakeWorker();
    const first = new RunClient(() => refusing).run(input(10));
    refusing.reply({
      type: "error",
      requestId: refusing.sent[0]?.requestId ?? -1,
      failure: { kind: "validation", message: "Bad input", issues: [] },
    });
    await expect(first).rejects.toThrow("Bad input");

    const broken = new FakeWorker();
    const second = new RunClient(() => broken).run(input(10));
    broken.fail("boom");
    await expect(second).rejects.toBeInstanceOf(RunFailedError);
  });

  it("cancels the run that is going when another starts, and on request", async () => {
    const workers: FakeWorker[] = [];
    const client = new RunClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    });
    const first = client.run(input(10));
    const second = client.run(input(20));
    await expect(first).rejects.toThrow("cancelled");
    expect(workers[0]?.terminated).toBe(true);

    client.cancel();
    await expect(second).rejects.toThrow("cancelled");
  });

  it("ignores an answer to a request that is not the current one", async () => {
    const worker = new FakeWorker();
    const promise = new RunClient(() => worker).run(input(10));
    worker.reply({ type: "summary", requestId: 999, summary: { ...summary, arrivedRequests: 1 } });
    expect(worker.terminated).toBe(false);
    worker.reply({ type: "summary", requestId: worker.sent[0]?.requestId ?? -1, summary });
    await expect(promise).resolves.toEqual(summary);
  });
});

/** Three servers in a row: the first is busy, the second is its neighbor, the third is far from both. */
function chain(): SimulationInput {
  const server = (id: string, cores: number) => ({
    ...base,
    id,
    kind: "application-server" as const,
    replicas: 1,
    coresPerReplica: cores,
    maxConcurrencyPerReplica: 100,
    maxQueueLengthPerReplica: 100,
  });
  const step = (nodeId: string) => ({
    nodeId: nodeId as never,
    cpuTimeMs: 10,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  return {
    ...input(95, 1),
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      server("a", 1),
      server("b", 16),
      server("c", 16),
    ],
    edges: [
      { id: "e1", sourceNodeId: "client", targetNodeId: "a", connection },
      { id: "e2", sourceNodeId: "a", targetNodeId: "b", connection },
      { id: "e3", sourceNodeId: "b", targetNodeId: "c", connection },
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 1000,
        steps: [step("a"), step("b"), step("c")],
      },
    ],
  };
}

describe("percentiles of a run", () => {
  it("are unavailable when part of the path is a flow, and not borrowed from the part that is not", () => {
    const flow = handleRunRequest({ type: "run", requestId: 1, input: input(100) });
    expect(flow.type === "summary" ? flow.summary : null).toMatchObject({
      p95LatencyMs: null,
      p99LatencyMs: null,
      percentiles: "unavailable",
    });
    const partly = summarizeRun(runHybridSimulation(chain()), chain());
    expect(partly.percentiles).toBe("unavailable");
    expect(partly.p95LatencyMs).toBeNull();
  });

  it("are measured when the request asks for every request to be simulated", () => {
    const response = handleRunRequest({
      type: "run",
      requestId: 1,
      input: input(100),
      everyRequest: true,
    });
    expect(response.type === "summary" ? response.summary.percentiles : null).toBe("measured");
  });

  it("refuses a run that simulates every request past the limits, and does not downgrade it", () => {
    const huge = input(100);
    const response = handleRunRequest({
      type: "run",
      requestId: 1,
      input: { ...huge, workload: { ...huge.workload, durationMs: 4_000_000 } },
      everyRequest: true,
    });
    expect(response.type).toBe("error");
    expect(response.type === "error" ? response.failure.kind : null).toBe("execution");
  });

  it("gives the same summary twice for a run of every request (it is deterministic)", () => {
    const request = { type: "run" as const, requestId: 1, input: input(100), everyRequest: true };
    expect(handleRunRequest(request)).toEqual(handleRunRequest(request));
  });

  it("are measured when every request is simulated from start to end", () => {
    const whole = input(100);
    const summary = summarizeRun(runHybridSimulation(whole, { busyThreshold: 0 }), whole);
    expect(summary.percentiles).toBe("measured");
    expect(summary.p95LatencyMs).toBeGreaterThanOrEqual(10);
    expect(summary.p99LatencyMs ?? 0).toBeGreaterThanOrEqual(summary.p95LatencyMs ?? Infinity);
  });
});
