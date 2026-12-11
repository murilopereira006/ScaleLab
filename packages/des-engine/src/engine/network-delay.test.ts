import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const options = { serviceTime: { kind: "constant" } } as const;

describe("network delay", () => {
  it("adds the latency of each edge once per call", () => {
    const result = runDiscreteEventSimulation(
      chainInput({
        steps: 2,
        cpuTimeMs: 10,
        latencyMs: 5,
        ratePerSecond: 5,
        arrivalModel: "deterministic",
      }),
      options,
    );

    // client -> api-0 (5) + 10 ms of CPU + api-0 -> api-1 (5) + 10 ms of CPU.
    expect(result.classes[0]?.meanLatencyMs).toBeCloseTo(30, 6);
  });

  it("makes no difference to the load, only to when it arrives", () => {
    const base = { steps: 2, ratePerSecond: 20, arrivalModel: "deterministic" } as const;
    const near = runDiscreteEventSimulation(chainInput({ ...base, latencyMs: 0 }), options);
    const far = runDiscreteEventSimulation(chainInput({ ...base, latencyMs: 50 }), options);

    expect(far.classes[0]?.arrived).toBe(near.classes[0]?.arrived);
    expect(far.classes[0]?.meanLatencyMs).toBeCloseTo(
      (near.classes[0]?.meanLatencyMs ?? 0) + 100,
      6,
    );
  });

  it("charges the latency of every hop through a load balancer and counts its traffic", () => {
    const result = runDiscreteEventSimulation(
      chainInput({
        withLoadBalancer: true,
        cpuTimeMs: 10,
        latencyMs: 4,
        ratePerSecond: 5,
        arrivalModel: "deterministic",
      }),
      options,
    );
    const balancer = result.nodes.find((node) => node.nodeId === "lb");

    // client -> lb (4) + lb -> api-0 (4) + 10 ms of CPU.
    expect(result.classes[0]?.meanLatencyMs).toBeCloseTo(18, 6);
    expect(balancer?.arrivals).toBe(result.classes[0]?.arrived);
  });
});
