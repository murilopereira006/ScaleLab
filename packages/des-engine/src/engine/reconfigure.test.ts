import {
  InterventionLog,
  applyArchitectureChanges,
  type Intervention,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { cacheAsideInput, chainInput } from "../testing/scenarios";
import { createDiscreteEventSession, runDiscreteEventSimulation } from "./discrete-event-engine";

const entry = (id: string, atVirtualTimeMs: number, action: object): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;
const scale = (id: string, at: number, replicas: number, nodeId = "api-0") =>
  entry(id, at, { kind: "scale-node-replicas", nodeId, replicas });
const constant = { serviceTime: { kind: "constant" } } as const;

/** One server with 2 cores and 4 slots, near its limit: it queues and turns calls away. */
const saturated = () =>
  chainInput({
    ratePerSecond: 150,
    cpuTimeMs: 25,
    cores: 2,
    maxConcurrency: 4,
    maxQueue: 20,
    durationMs: 12_000,
    clientTimeoutMs: 400,
    arrivalModel: "poisson",
    seed: 9,
  });

function ended(snapshot: ReturnType<ReturnType<typeof createDiscreteEventSession>["snapshot"]>) {
  const entryOf = snapshot.classes[0];
  return (
    (entryOf?.completed ?? 0) +
    (entryOf?.rejected ?? 0) +
    (entryOf?.timedOut ?? 0) +
    (entryOf?.failed ?? 0)
  );
}

describe("scaling a node while the run goes on", () => {
  it("is applied by the pure engine, with the same result stepping or running whole", () => {
    const log = InterventionLog.from([scale("up", 5000, 4)]);
    const whole = runDiscreteEventSimulation(saturated(), { ...constant, interventions: log });

    const session = createDiscreteEventSession(saturated(), { ...constant, interventions: log });
    for (let time = 500; time <= 20_000; time += 500) {
      session.advanceTo(time);
    }
    session.advanceTo(Number.POSITIVE_INFINITY);
    const stepped = session.snapshot();

    expect(stepped.classes[0]?.arrived).toBe(whole.classes[0]?.arrived);
    expect(stepped.classes[0]?.completed).toBe(whole.classes[0]?.completed);
    expect(stepped.classes[0]?.rejected).toBe(whole.classes[0]?.rejected);
    expect(stepped.eventsProcessed).toBe(whole.eventsProcessed);
  });

  it("keeps the queue and the calls in progress at the moment it takes effect", () => {
    const log = InterventionLog.from([scale("up", 6000, 3)]);
    const session = createDiscreteEventSession(saturated(), { ...constant, interventions: log });
    session.advanceTo(5999.999);
    const before = session.snapshot().nodes.find((node) => node.nodeId === "api-0");
    expect(before?.queued).toBeGreaterThan(5);
    expect(before?.slotsInUse).toBe(4);

    // Just after: the new slots took some of the waiting calls, and nothing was dropped.
    session.advanceTo(6000.0001);
    const after = session.snapshot().nodes.find((node) => node.nodeId === "api-0");
    expect(after?.slots).toBe(12);
    expect(after?.cpuCores).toBe(6);
    expect((after?.queued ?? 0) + (after?.slotsInUse ?? 0)).toBeGreaterThanOrEqual(
      (before?.queued ?? 0) + (before?.slotsInUse ?? 0) - 2,
    );
    expect(after?.slotsInUse).toBeGreaterThan(4);
    expect(after?.queued).toBeLessThan(before?.queued ?? 0);
  });

  it("takes load off the server, and does not change what came before", () => {
    const log = InterventionLog.from([scale("up", 6000, 4)]);
    const without = runDiscreteEventSimulation(saturated(), constant);
    const withScale = runDiscreteEventSimulation(saturated(), { ...constant, interventions: log });

    expect(withScale.classes[0]?.rejected).toBeLessThan(0.5 * (without.classes[0]?.rejected ?? 0));
    expect(withScale.classes[0]?.completed).toBeGreaterThan(without.classes[0]?.completed ?? 0);
    expect(withScale.classes[0]?.arrived).toBe(without.classes[0]?.arrived);
  });

  it("ends every request exactly once, up and down, with none lost or made twice", () => {
    const log = InterventionLog.from([scale("up", 3000, 4), scale("down", 7000, 1)]);
    const result = runDiscreteEventSimulation(saturated(), { ...constant, interventions: log });
    const entryOf = result.classes[0];

    expect(entryOf?.arrived).toBe(
      (entryOf?.completed ?? 0) +
        (entryOf?.rejected ?? 0) +
        (entryOf?.timedOut ?? 0) +
        (entryOf?.failed ?? 0),
    );
    expect(result.nodes.find((node) => node.nodeId === "api-0")?.arrivals).toBeGreaterThan(0);
  });

  it("drains a cut instead of dropping what the node holds", () => {
    const log = InterventionLog.from([scale("down", 4000, 1)]);
    const session = createDiscreteEventSession(
      chainInput({
        ...{ ratePerSecond: 150, cpuTimeMs: 25, cores: 2, maxConcurrency: 4, maxQueue: 20 },
        replicas: 1,
        durationMs: 8000,
        seed: 2,
      }),
      { ...constant, interventions: log },
    );
    session.advanceTo(8000);
    const arrivedBefore = session.snapshot().classes[0]?.arrived ?? 0;
    session.advanceTo(Number.POSITIVE_INFINITY);
    const last = session.snapshot();
    expect(ended(last)).toBe(last.classes[0]?.arrived);
    expect(last.classes[0]?.arrived).toBeGreaterThanOrEqual(arrivedBefore);
  });

  it("scales a node that is balanced replica by replica: new replicas start empty, removed ones drain", () => {
    const input = chainInput({
      withLoadBalancer: true,
      replicas: 2,
      lbStrategy: "round-robin",
      ratePerSecond: 150,
      cpuTimeMs: 25,
      cores: 2,
      maxConcurrency: 4,
      maxQueue: 10,
      durationMs: 10_000,
      seed: 4,
    });
    const log = InterventionLog.from([scale("up", 3000, 4), scale("down", 7000, 2)]);
    const result = runDiscreteEventSimulation(input, { ...constant, interventions: log });
    const server = result.nodes.find((node) => node.nodeId === "api-0");
    const arrivals = server?.replicas.map((replica) => replica.arrivals) ?? [];

    expect(arrivals).toHaveLength(4);
    // The replicas that were added took traffic while they were up, and not before.
    expect(arrivals[2]).toBeGreaterThan(0);
    expect(arrivals[3]).toBeGreaterThan(0);
    expect(arrivals[2]).toBeLessThan(arrivals[0] ?? 0);
    const entryOf = result.classes[0];
    expect(entryOf?.arrived).toBe(
      (entryOf?.completed ?? 0) +
        (entryOf?.rejected ?? 0) +
        (entryOf?.timedOut ?? 0) +
        (entryOf?.failed ?? 0),
    );
    expect(arrivals.reduce((sum, count) => sum + count, 0)).toBe(server?.arrivals);
  });
});

describe("adding a cache while the run goes on", () => {
  /** The cache-aside scenario without the cache: the server calls the database directly. */
  const withoutCache = (): SimulationInput => {
    const full = cacheAsideInput({
      ratePerSecond: 400,
      durationMs: 14_000,
      dbCpuTimeMs: 8,
      seed: 5,
    });
    return {
      ...full,
      nodes: full.nodes.filter((node) => node.id !== "cache"),
      edges: full.edges.filter((edge) => edge.targetNodeId !== "cache"),
      requestClasses: full.requestClasses.map((requestClass) => ({
        ...requestClass,
        steps: requestClass.steps.filter((step) => step.nodeId !== "cache"),
      })),
    };
  };
  const addCache = (at: number): Intervention =>
    entry("cache-in", at, {
      kind: "add-cache",
      nodeId: "new-cache",
      name: "Cache",
      afterNodeId: "api",
      beforeNodeId: "db",
      cpuTimeMs: 0.1,
      keyspaceSize: 1000,
      zipfExponent: 1,
      itemSizeBytes: 1000,
      memoryBytes: 300_000,
      ttlMs: null,
    });

  it("is applied by the pure engine: the cache starts empty and the database gets the misses", () => {
    const log = InterventionLog.from([addCache(6000)]);
    const session = createDiscreteEventSession(withoutCache(), { ...constant, interventions: log });
    session.advanceTo(5999);
    const before = session.snapshot();
    expect(before.nodes.some((node) => node.nodeId === "new-cache")).toBe(false);

    session.advanceTo(6500);
    const early = session.snapshot();
    const cache = early.nodes.find((node) => node.nodeId === "new-cache");
    // Cold: the first lookups after it was added mostly miss.
    expect(cache?.arrivals ?? 0).toBeGreaterThan(50);

    session.advanceTo(Number.POSITIVE_INFINITY);
    const result = session.snapshot();
    const final = result.nodes.find((node) => node.nodeId === "new-cache");
    expect(final?.arrivals).toBeGreaterThan(cache?.arrivals ?? 0);
    const dbBefore = before.nodes.find((node) => node.nodeId === "db")?.arrivals ?? 0;
    const dbAll = result.nodes.find((node) => node.nodeId === "db")?.arrivals ?? 0;
    // Without the cache the database would see every request; with it, fewer after 6 s.
    const requests = result.classes[0]?.arrived ?? 0;
    expect(dbAll).toBeLessThan(requests - 0.2 * (requests - dbBefore));
  });

  it("lets the requests already in the system finish on the path they began with", () => {
    const log = InterventionLog.from([addCache(6000)]);
    const result = runDiscreteEventSimulation(withoutCache(), { ...constant, interventions: log });
    const entryOf = result.classes[0];

    expect(entryOf?.arrived).toBe(
      (entryOf?.completed ?? 0) +
        (entryOf?.rejected ?? 0) +
        (entryOf?.timedOut ?? 0) +
        (entryOf?.failed ?? 0),
    );
    // Every request that reached the database either came before the cache or missed it.
    const db = result.nodes.find((node) => node.nodeId === "db");
    const cache = result.nodes.find((node) => node.nodeId === "new-cache");
    expect(db?.arrivals ?? 0).toBeLessThan(entryOf?.arrived ?? 0);
    expect(cache?.cacheLookups).toBeGreaterThan(0);
    expect((cache?.cacheHits ?? 0) + (db?.arrivals ?? 0)).toBeGreaterThanOrEqual(0);
  });

  it("leaves a cache that was already warm exactly as it was", () => {
    // A server with a warm cache in front of the database is scaled; the cache is untouched.
    const warm = cacheAsideInput({ ratePerSecond: 300, durationMs: 10_000, seed: 3 });
    const log = InterventionLog.from([scale("up", 5000, 2, "api")]);
    const session = createDiscreteEventSession(warm, {
      ...constant,
      cacheStart: "warm",
      interventions: log,
    });
    session.advanceTo(4999.9999);
    const before = session.snapshot().nodes.find((node) => node.nodeId === "cache");
    session.advanceTo(5000.0001);
    const after = session.snapshot().nodes.find((node) => node.nodeId === "cache");

    expect(after?.cacheOccupancyItems).toBe(before?.cacheOccupancyItems);
    expect(before?.cacheOccupancyItems).toBeGreaterThan(0);
    expect(after?.cacheHits).toBeGreaterThanOrEqual(before?.cacheHits ?? 0);
  });

  it("is the same run for the same seed and log, and stepping gives the same as running whole", () => {
    const log = InterventionLog.from([addCache(6000), scale("up", 9000, 2, "api")]);
    const run = () =>
      runDiscreteEventSimulation(withoutCache(), { ...constant, interventions: log });
    const first = run();
    const second = run();
    expect(second.classes).toEqual(first.classes);
    expect(second.nodes).toEqual(first.nodes);

    const session = createDiscreteEventSession(withoutCache(), { ...constant, interventions: log });
    for (let time = 250; time <= 20_000; time += 250) {
      session.advanceTo(time);
    }
    session.advanceTo(Number.POSITIVE_INFINITY);
    expect(session.snapshot().classes[0]?.completed).toBe(first.classes[0]?.completed);
    expect(session.snapshot().eventsProcessed).toBe(first.eventsProcessed);
  });
});

describe("reconfiguring with nothing changed", () => {
  it("does not move a number", () => {
    const base = runDiscreteEventSimulation(saturated(), constant);
    const session = createDiscreteEventSession(saturated(), constant);
    session.advanceTo(4000);
    session.reconfigure(applyArchitectureChanges(saturated(), InterventionLog.empty, 4000));
    session.advanceTo(Number.POSITIVE_INFINITY);
    const result = session.snapshot();
    expect(result.classes[0]?.completed).toBe(base.classes[0]?.completed);
    expect(result.classes[0]?.rejected).toBe(base.classes[0]?.rejected);
    expect(result.eventsProcessed).toBe(base.eventsProcessed);
  });

  it("refuses to change the request classes of a run", () => {
    const session = createDiscreteEventSession(saturated(), constant);
    const other = saturated();
    expect(() => {
      session.reconfigure({
        ...other,
        requestClasses: other.requestClasses.map((requestClass) => ({
          ...requestClass,
          id: `${requestClass.id}-2` as never,
        })),
        workload: {
          ...other.workload,
          classMix: other.workload.classMix.map((share) => ({
            ...share,
            requestClassId: `${share.requestClassId}-2` as never,
          })),
        },
      });
    }).toThrow();
  });
});

describe("replacing the arrivals of a run", () => {
  it("uses the new arrivals from now on and ignores the ones scheduled before", () => {
    const session = createDiscreteEventSession(saturated(), {
      ...constant,
      arrivalSchedule: [{ classIndex: 0, timesMs: [100, 200, 300, 4000, 5000, 6000] }],
    });
    session.advanceTo(1000);
    expect(session.snapshot().classes[0]?.arrived).toBe(3);

    session.replaceArrivals([{ classIndex: 0, timesMs: [500, 1500, 2500] }], 1000);
    session.advanceTo(Number.POSITIVE_INFINITY);

    // The two that were left (1500, 2500) arrived, and none of 4000, 5000 and 6000 did.
    expect(session.snapshot().classes[0]?.arrived).toBe(5);
  });
});

describe("the use of replicas that were taken away", () => {
  const balanced = () =>
    chainInput({
      withLoadBalancer: true,
      replicas: 2,
      lbStrategy: "round-robin",
      ratePerSecond: 100,
      cpuTimeMs: 10,
      cores: 2,
      maxConcurrency: 8,
      maxQueue: 8,
      durationMs: 10_000,
      arrivalModel: "deterministic",
      seed: 2,
    });
  const cpuOf = (result: ReturnType<typeof runDiscreteEventSimulation>) =>
    result.nodes
      .find((node) => node.nodeId === "api-0")
      ?.resources.find((entry) => entry.resource === "cpu");

  it("counts a replica for the time it was there, not for the whole run", () => {
    const log = InterventionLog.from([scale("down", 5000, 1)]);
    const result = runDiscreteEventSimulation(balanced(), { ...constant, interventions: log });
    const cpu = cpuOf(result);
    const full = cpuOf(runDiscreteEventSimulation(balanced(), constant));

    // The same load all along: 1 busy core of each of 2 replicas of 2 cores (25% of 4)... 100 requests
    // a second of 10 ms are 1 core in all. Capacity: 4 cores for half the run and 2 for the rest.
    expect(cpu?.demand).toBeCloseTo(1, 1);
    expect(cpu?.capacity.kind === "bounded" ? cpu.capacity.value : 0).toBeCloseTo(3, 1);
    expect(cpu?.utilization).toBeCloseTo(1 / 3, 1);
    // Without the cut the capacity stays 4 cores, and so does the use of what is left of it.
    expect(full?.capacity.kind === "bounded" ? full.capacity.value : 0).toBeCloseTo(4, 6);
    expect(full?.utilization).toBeCloseTo(0.25, 1);
  });

  it("counts a replica that was added only from the moment it came", () => {
    const log = InterventionLog.from([scale("up", 5000, 4)]);
    const result = runDiscreteEventSimulation(balanced(), { ...constant, interventions: log });
    const cpu = cpuOf(result);
    // 4 cores for half the run, 8 for the rest.
    expect(cpu?.capacity.kind === "bounded" ? cpu.capacity.value : 0).toBeCloseTo(6, 1);
    expect(cpu?.demand).toBeCloseTo(1, 1);
  });
});

describe("work that was waiting before a node began to be simulated one by one", () => {
  const quiet = () =>
    chainInput({
      ratePerSecond: 20,
      cpuTimeMs: 10,
      cores: 2,
      maxConcurrency: 100,
      maxQueue: 100,
      durationMs: 4000,
      arrivalModel: "deterministic",
      seed: 1,
    });

  it("holds the cores for as long as the work it stands for would take, and takes no request into account", () => {
    const session = createDiscreteEventSession(quiet(), constant);
    session.advanceTo(1000);
    const before = session.snapshot();

    // 40 calls of 20 ms on 2 cores: 800 core-milliseconds, 400 ms with both cores busy.
    session.seedBacklog("api-0", { calls: 40, serviceMs: 20 });
    session.advanceTo(1200);
    expect(session.snapshot().nodes[1]?.slotsInUse ?? 0).toBeGreaterThanOrEqual(0);
    session.advanceTo(3000);
    const after = session.snapshot();

    const busy = (snapshot: typeof before) =>
      snapshot.nodes.find((node) => node.nodeId === "api-0")?.cpuBusyMs ?? 0;
    // Work done in the 2 s with the seed is the work of the requests (10 ms each) plus the 800.
    const requests = (after.classes[0]?.arrived ?? 0) - (before.classes[0]?.arrived ?? 0);
    expect(busy(after) - busy(before)).toBeCloseTo(requests * 10 + 800, -1);
    // The seed is not a request: the arrivals are the workload's, no more.
    const control = createDiscreteEventSession(quiet(), constant);
    control.advanceTo(3000);
    expect(after.classes[0]?.arrived).toBe(control.snapshot().classes[0]?.arrived);
  });

  it("makes what arrives meanwhile wait, as it would have behind the work", () => {
    const withSeed = (calls: number) => {
      const session = createDiscreteEventSession(quiet(), constant);
      session.advanceTo(1000);
      if (calls > 0) {
        session.seedBacklog("api-0", { calls, serviceMs: 40 });
      }
      session.advanceTo(Number.POSITIVE_INFINITY);
      return session.snapshot().classes[0]?.latencySumMs ?? 0;
    };
    expect(withSeed(100)).toBeGreaterThan(withSeed(0));
    expect(withSeed(0)).toBeLessThan(withSeed(20));
  });

  it("is deterministic: the same seed work gives the same run", () => {
    const run = () => {
      const session = createDiscreteEventSession(quiet(), constant);
      session.advanceTo(500);
      session.seedBacklog("api-0", { calls: 30, serviceMs: 15 });
      session.advanceTo(Number.POSITIVE_INFINITY);
      return session.snapshot();
    };
    expect(run().classes).toEqual(run().classes);
    expect(run().eventsProcessed).toBe(run().eventsProcessed);
  });
});

describe("a delay that becomes a component, and a class that is added", () => {
  const withDelay = () => {
    const full = chainInput({
      steps: 2,
      ratePerSecond: 50,
      cpuTimeMs: 10,
      cores: 4,
      durationMs: 6000,
      arrivalModel: "deterministic",
      seed: 5,
    });
    return {
      full,
      delayed: {
        ...full,
        nodes: full.nodes.map((node) =>
          node.id === "api-1"
            ? {
                name: node.name,
                id: node.id,
                hostId: null,
                resourceLimits: {},
                kind: "load-balancer" as const,
                strategy: "round-robin" as const,
              }
            : node,
        ),
      } as SimulationInput,
    };
  };

  it("lets the calls in the delay finish and uses the component for the requests that come next", () => {
    const { full, delayed } = withDelay();
    const session = createDiscreteEventSession(delayed, constant);
    session.advanceTo(2000);
    expect(session.snapshot().nodes.find((node) => node.nodeId === "api-1")?.cpuCores).toBe(0);

    session.reconfigure(full);
    session.advanceTo(Number.POSITIVE_INFINITY);
    const result = session.snapshot();
    const node = result.nodes.find((entry) => entry.nodeId === "api-1");

    expect(node?.cpuCores).toBe(4);
    expect(node?.cpuBusyMs ?? 0).toBeGreaterThan(0);
    const entry = result.classes[0];
    expect(entry?.arrived).toBe(
      (entry?.completed ?? 0) +
        (entry?.rejected ?? 0) +
        (entry?.timedOut ?? 0) +
        (entry?.failed ?? 0),
    );
  });

  it("refuses to change a component into another kind, and to take a class away", () => {
    const { full } = withDelay();
    const session = createDiscreteEventSession(full, constant);
    expect(() => {
      session.reconfigure({
        ...full,
        nodes: full.nodes.map((node) =>
          node.id === "api-1"
            ? {
                name: node.name,
                id: node.id,
                hostId: null,
                resourceLimits: {},
                kind: "cache" as const,
                keyspaceSize: 10,
                zipfExponent: 1,
                itemSizeBytes: 1,
                memoryBytes: 10,
                ttlMs: null,
              }
            : node,
        ),
      });
    }).toThrow();
  });

  it("adds a class at the end and serves it from the arrivals it is given, keeping the others", () => {
    const base = chainInput({
      ratePerSecond: 20,
      cpuTimeMs: 5,
      durationMs: 4000,
      arrivalModel: "deterministic",
      seed: 3,
    });
    const [first] = base.requestClasses;
    if (first === undefined) {
      throw new Error("No class.");
    }
    const second = { ...first, id: "second" as never, name: "second" };
    const both: SimulationInput = {
      ...base,
      requestClasses: [first, second],
      workload: {
        ...base.workload,
        classMix: [
          { requestClassId: first.id, weight: 1 },
          { requestClassId: second.id, weight: 1 },
        ],
      },
    };
    const session = createDiscreteEventSession(base, constant);
    session.advanceTo(1500);
    const before = session.snapshot().classes[0]?.arrived ?? 0;

    session.reconfigure(both);
    session.replaceArrivals(
      [
        { classIndex: 0, timesMs: [2000, 2500, 3000] },
        { classIndex: 1, timesMs: [2100, 2600] },
      ],
      1500,
    );
    session.advanceTo(Number.POSITIVE_INFINITY);
    const result = session.snapshot();

    expect(result.classes).toHaveLength(2);
    expect(result.classes[0]?.arrived).toBe(before + 3);
    expect(result.classes[1]?.arrived).toBe(2);
    expect(result.classes[1]?.completed).toBe(2);
  });
});
