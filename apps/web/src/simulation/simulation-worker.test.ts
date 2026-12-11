import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it, vi } from "vitest";
import {
  AnalysisCancelledError,
  AnalysisFailedError,
  AnalyticalWorkerClient,
  handleAnalyticalRequest,
  type WorkerLike,
} from "./index";
import type { AnalyzeRequest, AnalyzeResponse } from "./analytical-worker-protocol";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 1,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;

function createInput(stepNodeId = "api"): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 2,
        maxConcurrencyPerReplica: 20,
        maxQueueLengthPerReplica: 5,
      },
    ],
    edges: [{ id: "e1", sourceNodeId: "client", targetNodeId: "api", connection }],
    requestClasses: [
      {
        id: "read" as never,
        name: "Read",
        clientTimeoutMs: 1000,
        steps: [
          { nodeId: stepNodeId as never, cpuTimeMs: 5, diskIops: 0, connectionHoldTimeMs: 0 },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 100 },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

/** A worker stand-in that the test controls. */
class FakeWorker implements WorkerLike {
  readonly requests: AnalyzeRequest[] = [];
  isTerminated = false;
  private messageListener: ((event: { data: AnalyzeResponse }) => void) | null = null;
  private errorListener: ((event: { message?: string }) => void) | null = null;

  postMessage(message: AnalyzeRequest): void {
    this.requests.push(message);
  }

  terminate(): void {
    this.isTerminated = true;
  }

  addEventListener(type: "message" | "error", listener: never): void {
    if (type === "message") {
      this.messageListener = listener;
    } else {
      this.errorListener = listener;
    }
  }

  reply(response: AnalyzeResponse): void {
    this.messageListener?.({ data: response });
  }

  crash(message: string): void {
    this.errorListener?.({ message });
  }
}

describe("handleAnalyticalRequest", () => {
  it("runs the engine and answers with the result and the request id", () => {
    const response = handleAnalyticalRequest({
      type: "analyze",
      requestId: 7,
      input: createInput(),
    });

    expect(response.type).toBe("result");
    expect(response.requestId).toBe(7);
    if (response.type === "result") {
      expect(response.result.engine.name).toBe("analytical");
      expect(
        response.result.nodes.find((node) => node.nodeId === "api")?.arrivalRatePerSecond,
      ).toBe(100);
    }
  });

  it("turns validation problems into a failure that can cross the worker boundary", () => {
    const response = handleAnalyticalRequest({
      type: "analyze",
      requestId: 1,
      input: createInput("ghost"),
    });

    expect(response.type).toBe("error");
    if (response.type === "error") {
      expect(response.failure.kind).toBe("validation");
      expect(response.failure.issues[0]?.code).toBe("UNKNOWN_STEP_NODE");
      expect(() => structuredClone(response)).not.toThrow();
    }
  });

  it("reports anything unexpected without letting the worker die", () => {
    const response = handleAnalyticalRequest({
      type: "analyze",
      requestId: 2,
      input: null as never,
    });

    expect(response).toMatchObject({ type: "error", failure: { kind: "unexpected" } });
  });

  it("produces a result that survives structured cloning, as every worker message does", () => {
    const response = handleAnalyticalRequest({
      type: "analyze",
      requestId: 3,
      input: createInput(),
    });

    expect(structuredClone(response)).toEqual(response);
  });
});

describe("AnalyticalWorkerClient", () => {
  function createClient() {
    const workers: FakeWorker[] = [];
    const client = new AnalyticalWorkerClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    });
    return { client, workers };
  }

  it("sends the input to the worker and resolves with its result", async () => {
    const { client, workers } = createClient();

    const promise = client.run(createInput());
    const [worker] = workers;
    const request = worker?.requests[0];
    expect(request?.type).toBe("analyze");
    if (request !== undefined) {
      worker?.reply(handleAnalyticalRequest(request));
    }

    await expect(promise).resolves.toMatchObject({ kind: "analytical" });
  });

  it("rejects with the failure the worker reports", async () => {
    const { client, workers } = createClient();

    const promise = client.run(createInput("ghost"));
    const request = workers[0]?.requests[0];
    if (request !== undefined) {
      workers[0]?.reply(handleAnalyticalRequest(request));
    }

    await expect(promise).rejects.toBeInstanceOf(AnalysisFailedError);
    await promise.catch((error: unknown) => {
      expect((error as AnalysisFailedError).failure.kind).toBe("validation");
    });
  });

  it("stops the computation for real when cancelled", async () => {
    const { client, workers } = createClient();

    const promise = client.run(createInput());
    client.cancel();

    await expect(promise).rejects.toBeInstanceOf(AnalysisCancelledError);
    expect(workers[0]?.isTerminated).toBe(true);
  });

  it("cancels the previous analysis when a new one starts, and uses a fresh worker", async () => {
    const { client, workers } = createClient();

    const first = client.run(createInput());
    const second = client.run(createInput());

    await expect(first).rejects.toBeInstanceOf(AnalysisCancelledError);
    expect(workers).toHaveLength(2);
    const request = workers[1]?.requests[0];
    if (request !== undefined) {
      workers[1]?.reply(handleAnalyticalRequest(request));
    }
    await expect(second).resolves.toMatchObject({ kind: "analytical" });
  });

  it("ignores a late reply to a request that was replaced", async () => {
    const { client, workers } = createClient();
    const first = client.run(createInput());
    const staleRequest = workers[0]?.requests[0];
    const second = client.run(createInput());
    first.catch(() => undefined);

    // The terminated worker answers anyway: the reply must not resolve the newer request.
    if (staleRequest !== undefined) {
      workers[0]?.reply(handleAnalyticalRequest(staleRequest));
    }
    const settled = vi.fn();
    void second.then(settled, settled);
    await Promise.resolve();

    expect(settled).not.toHaveBeenCalled();
    client.dispose();
    await second.catch(() => undefined);
  });

  it("reports a crashed worker as a failure and recovers on the next request", async () => {
    const { client, workers } = createClient();

    const promise = client.run(createInput());
    workers[0]?.crash("boom");

    await expect(promise).rejects.toMatchObject({
      failure: { kind: "unexpected", message: "boom" },
    });
    const next = client.run(createInput());
    expect(workers).toHaveLength(2);
    client.dispose();
    await next.catch(() => undefined);
  });

  it("releases the worker on dispose", async () => {
    const { client, workers } = createClient();
    const promise = client.run(createInput());

    client.dispose();

    await expect(promise).rejects.toBeInstanceOf(AnalysisCancelledError);
    expect(workers[0]?.isTerminated).toBe(true);
  });
});
