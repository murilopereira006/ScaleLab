import { ValidationError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import type { SimulationOptions } from "./simulation";

const input = chainInput({
  withLoadBalancer: true,
  replicas: 3,
  cpuTimeMs: 5,
  ratePerSecond: 100,
  durationMs: 10_000,
  arrivalModel: "deterministic",
});
const outage = [{ nodeId: "api-0", replicaIndex: 1, atMs: 2000, durationMs: 3000 }] as const;

function run(options: SimulationOptions) {
  const result = runDiscreteEventSimulation(input, {
    serviceTime: { kind: "constant" },
    ...options,
  });
  const server = result.nodes.find((node) => node.nodeId === "api-0");
  const replica = server?.replicas[1];
  if (replica === undefined) {
    throw new Error("No replica.");
  }
  return { result, replica };
}

describe("health check routing", () => {
  it("keeps sending calls to a dead replica when there is no health check", () => {
    const { replica } = run({ failures: outage });

    // A third of 100 requests per second, for 3 seconds.
    expect(replica.refusals).toBeGreaterThan(90);
  });

  it("takes the replica out of rotation after the time it needs to notice", () => {
    const { replica, result } = run({
      failures: outage,
      healthCheck: { detectionMs: 300, recoveryMs: 0 },
    });

    // Only what reaches the dead replica during the 300 ms before it is noticed is lost.
    expect(replica.refusals).toBeGreaterThan(5);
    expect(replica.refusals).toBeLessThan(15);
    expect(result.classes[0]?.failed).toBe(replica.refusals);
  });

  it("puts the replica back in rotation after it recovers, and not before", () => {
    const quick = run({ failures: outage, healthCheck: { detectionMs: 0, recoveryMs: 0 } });
    const slow = run({ failures: outage, healthCheck: { detectionMs: 0, recoveryMs: 2000 } });

    expect(quick.replica.arrivals).toBeGreaterThan(slow.replica.arrivals);
    // The slow check keeps it out for two more seconds: a third of 100 per second, for 2 s.
    expect(quick.replica.arrivals - slow.replica.arrivals).toBeGreaterThan(55);
    expect(quick.replica.arrivals - slow.replica.arrivals).toBeLessThan(75);
    // After reintegration, it takes its share again.
    expect(slow.replica.arrivals).toBeGreaterThan(150);
  });

  it("serves everything by the others while one replica is out", () => {
    const { result } = run({ failures: outage, healthCheck: { detectionMs: 0, recoveryMs: 0 } });

    expect(result.classes[0]?.failed).toBeLessThanOrEqual(1);
  });

  it("refuses the calls when every replica is out of rotation", () => {
    const { result } = run({
      failures: [{ nodeId: "api-0", atMs: 2000, durationMs: 1000 }],
      healthCheck: { detectionMs: 0, recoveryMs: 0 },
    });

    expect(result.classes[0]?.failed).toBeGreaterThan(80);
  });

  it("refuses a failure of a replica that does not exist", () => {
    expect(() =>
      runDiscreteEventSimulation(input, {
        failures: [{ nodeId: "api-0", replicaIndex: 7, atMs: 0, durationMs: 1 }],
      }),
    ).toThrow(ValidationError);
  });
});
