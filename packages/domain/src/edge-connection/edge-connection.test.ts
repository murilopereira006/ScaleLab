import { describe, expect, it } from "vitest";
import { edgeSchema } from "../architecture";
import {
  DEFAULT_EDGE_CONNECTION,
  MAX_REPLICA_WEIGHTS,
  MAX_RETRIES_PER_EDGE,
  createDefaultEdgeConnection,
  edgeConnectionSchema,
} from "./edge-connection";

describe("edgeConnectionSchema", () => {
  it("accepts the default connection", () => {
    expect(edgeConnectionSchema.safeParse(DEFAULT_EDGE_CONNECTION).success).toBe(true);
  });

  it.each([
    { latencyMs: -1 },
    { timeoutMs: 0 },
    { maxRetries: -1 },
    { maxRetries: MAX_RETRIES_PER_EDGE + 1 },
    { maxRetries: 1.5 },
    { retryJitterRatio: 1.5 },
    { retryBackoff: "random" },
    { protocol: "carrier-pigeon" },
    { replicaWeights: [1, 0] },
    { replicaWeights: [2, -1] },
    { replicaWeights: [Number.POSITIVE_INFINITY] },
    { replicaWeights: [Number.NaN] },
    { replicaWeights: Array.from({ length: MAX_REPLICA_WEIGHTS + 1 }, () => 1) },
  ])("rejects %j", (invalidOverride) => {
    const result = edgeConnectionSchema.safeParse({
      ...DEFAULT_EDGE_CONNECTION,
      ...invalidOverride,
    });

    expect(result.success).toBe(false);
  });

  it("has equal weights by default, stated explicitly", () => {
    expect(DEFAULT_EDGE_CONNECTION.replicaWeights).toEqual([]);
  });

  it("accepts positive weights, a list without weights and a connection that never had any", () => {
    const { replicaWeights: ignored, ...withoutWeights } = DEFAULT_EDGE_CONNECTION;

    expect(ignored).toEqual([]);
    expect(
      edgeConnectionSchema.safeParse({ ...DEFAULT_EDGE_CONNECTION, replicaWeights: [3, 0.5, 1] })
        .success,
    ).toBe(true);
    expect(edgeConnectionSchema.safeParse(withoutWeights).success).toBe(true);
  });

  it("allows an explicit absence of per-edge timeout", () => {
    expect(
      edgeConnectionSchema.safeParse({ ...DEFAULT_EDGE_CONNECTION, timeoutMs: null }).success,
    ).toBe(true);
  });

  it("picks a protocol that fits the kind of traffic", () => {
    expect(createDefaultEdgeConnection("sql").protocol).toBe("sql");
    expect(createDefaultEdgeConnection("request").protocol).toBe("http");
    expect(createDefaultEdgeConnection("message").protocol).toBe("amqp");
  });
});

describe("edge with a connection", () => {
  const baseEdge = {
    id: "e1",
    sourceNodeId: "a",
    sourcePortId: "out",
    targetNodeId: "b",
    targetPortId: "in",
  };

  it("applies the default connection when none is given", () => {
    expect(edgeSchema.parse(baseEdge).connection).toEqual(DEFAULT_EDGE_CONNECTION);
  });

  it("keeps an explicit connection", () => {
    const edge = edgeSchema.parse({
      ...baseEdge,
      connection: { ...DEFAULT_EDGE_CONNECTION, maxRetries: 3, retryBackoff: "exponential" },
    });

    expect(edge.connection.maxRetries).toBe(3);
  });
});
