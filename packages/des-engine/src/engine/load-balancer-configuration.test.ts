import { simulationInputSchema, type SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { chainInput, type ChainOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import type { SimulationOptions } from "./simulation";

const constant = { serviceTime: { kind: "constant" } } as const;

function run(input: SimulationInput, options: SimulationOptions = {}) {
  return runDiscreteEventSimulation(input, { ...constant, ...options });
}

const shares = (input: SimulationInput, options: SimulationOptions = {}) => {
  const replicas =
    run(input, options).nodes.find((node) => node.nodeId === "api-0")?.replicas ?? [];
  const total = replicas.reduce((sum, replica) => sum + replica.arrivals, 0);
  return replicas.map((replica) => replica.arrivals / total);
};

const weighted: ChainOptions = {
  withLoadBalancer: true,
  replicas: 3,
  lbStrategy: "weighted",
  ratePerSecond: 100,
  durationMs: 12_000,
  arrivalModel: "deterministic",
};

describe("weights stored on the connection", () => {
  it("decide the shares of the replicas, with no option given", () => {
    const [a, b, c] = shares(chainInput({ ...weighted, replicaWeights: [3, 2, 1] }));

    expect(a).toBeCloseTo(0.5, 2);
    expect(b).toBeCloseTo(1 / 3, 2);
    expect(c).toBeCloseTo(1 / 6, 2);
  });

  it("give equal shares when the list is empty or missing", () => {
    for (const replicaWeights of [[], undefined]) {
      const result = shares(
        chainInput({ ...weighted, ...(replicaWeights === undefined ? {} : { replicaWeights }) }),
      );

      for (const share of result) {
        expect(share).toBeCloseTo(1 / 3, 2);
      }
    }
  });

  it("count a replica without a weight as 1", () => {
    const [a, b, c] = shares(chainInput({ ...weighted, replicaWeights: [2] }));

    expect(a).toBeCloseTo(0.5, 2);
    expect(b).toBeCloseTo(0.25, 2);
    expect(c).toBeCloseTo(0.25, 2);
  });

  it("are overridden by the option, which is for experiments and tests", () => {
    const input = chainInput({ ...weighted, replicaWeights: [3, 2, 1] });

    const [a] = shares(input, { replicaWeights: { lb: [1, 1, 1] } });

    expect(a).toBeCloseTo(1 / 3, 2);
  });

  it("give the same run as the same weights given as an option", () => {
    const fromProject = run(chainInput({ ...weighted, replicaWeights: [3, 2, 1] }));
    const fromOption = run(chainInput(weighted), { replicaWeights: { lb: [3, 2, 1] } });

    expect(fromProject).toEqual(fromOption);
  });
});

describe("health check stored on the balancer", () => {
  const outage = { nodeId: "api-0", replicaIndex: 1, atMs: 2000, durationMs: 3000 } as const;
  const base: ChainOptions = {
    withLoadBalancer: true,
    replicas: 3,
    cpuTimeMs: 5,
    ratePerSecond: 100,
    durationMs: 10_000,
    arrivalModel: "deterministic",
  };

  it("takes a dead replica out of rotation after the configured time", () => {
    const withoutCheck = run(chainInput(base), { failures: [outage] });
    const withCheck = run(
      chainInput({ ...base, lbHealthCheck: { detectionMs: 300, recoveryMs: 0 } }),
      {
        failures: [outage],
      },
    );

    expect(withoutCheck.classes[0]?.failed).toBeGreaterThan(90);
    expect(withCheck.classes[0]?.failed).toBeGreaterThan(5);
    expect(withCheck.classes[0]?.failed).toBeLessThan(15);
  });

  it("does nothing when the balancer has none, as before the setting existed", () => {
    const explicitlyOff = run(chainInput({ ...base }), { failures: [outage] });

    expect(explicitlyOff.classes[0]?.failed).toBeGreaterThan(90);
  });

  it("gives the same run as the same check given as an option", () => {
    const fromProject = run(
      chainInput({ ...base, lbHealthCheck: { detectionMs: 300, recoveryMs: 500 } }),
      {
        failures: [outage],
      },
    );
    const fromOption = run(chainInput(base), {
      failures: [outage],
      healthCheck: { detectionMs: 300, recoveryMs: 500 },
    });

    expect(fromProject).toEqual(fromOption);
  });

  it("keeps the state of a replica out of the input, so it cannot be saved", () => {
    const input = chainInput({ ...base, lbHealthCheck: { detectionMs: 300, recoveryMs: 500 } });
    const before = JSON.stringify(input);

    run(input, { failures: [outage] });

    expect(JSON.stringify(input)).toBe(before);
    expect(before).not.toMatch(/healthy|routable/i);
  });
});

describe("reproducibility of the stored configuration", () => {
  it("gives the same result for the same configuration and seed, and after saving and loading it", () => {
    const input = chainInput({
      ...weighted,
      arrivalModel: "poisson",
      replicaWeights: [4, 2, 1],
      lbHealthCheck: { detectionMs: 200, recoveryMs: 200 },
      seed: 17,
    });
    const saved: unknown = JSON.parse(JSON.stringify(input));
    // Loading goes through the same schema as any input, so a bad file would fail here.
    const reloaded = simulationInputSchema.parse(saved);
    const options = {
      failures: [{ nodeId: "api-0", replicaIndex: 0, atMs: 3000, durationMs: 2000 }],
    };

    const first = runDiscreteEventSimulation(input, options);

    expect(runDiscreteEventSimulation(input, options)).toEqual(first);
    expect(runDiscreteEventSimulation(reloaded, options)).toEqual(first);
  });
});
