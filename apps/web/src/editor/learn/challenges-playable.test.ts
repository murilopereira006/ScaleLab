import type { ProjectDraft } from "@scalelab/application";
import {
  blackFridayChallenge,
  homeBlogChallenge,
  startChallenge,
  tasksApiChallenge,
  urlShortenerChallenge,
} from "@scalelab/education";
import { describe, expect, it } from "vitest";
import { handleRunRequest } from "../../simulation/run/handle-run-request";
import { RunIncompleteError } from "../../simulation/run/run-client";
import { judgeChallenge, type ChallengeRunner } from "./judge-challenge";

/**
 * A challenge is only a game if it can be lost as it starts and won by a sensible change, and
 * if the wasteful way to win does not win. These runs are the real thing: the same engine, the
 * same prices and the same seed the learner gets.
 */
const runner: ChallengeRunner = {
  run: (input, options) => {
    const response = handleRunRequest({ type: "run", requestId: 1, input, ...options });
    if (response.type !== "summary") {
      return Promise.reject(new Error(response.failure.message));
    }
    return Promise.resolve(response.summary);
  },
};

function withConfig(
  draft: ProjectDraft,
  id: string,
  config: Record<string, unknown>,
): ProjectDraft {
  return {
    ...draft,
    architecture: {
      ...draft.architecture,
      nodes: draft.architecture.nodes.map((node) =>
        node.id === id ? { ...node, config: { ...node.config, ...config } } : node,
      ),
    },
  };
}

/** A cache that one request class asks first, as a learner would draw it. */
function withCache(
  draft: ProjectDraft,
  options: { readonly caller: string; readonly requestClass: string; readonly system: string },
): ProjectDraft {
  const cache = {
    id: "cache",
    componentType: "cache",
    name: "Cache",
    config: {
      keyspaceSize: 1_000_000,
      zipfExponent: 1,
      itemSizeBytes: 512,
      memoryBytes: 256 * 1024 * 1024,
      ttlMs: 300_000,
    },
    systemIds: [options.system],
  };
  const [firstEdge] = draft.architecture.edges;
  return {
    ...draft,
    architecture: {
      ...draft.architecture,
      nodes: [
        ...draft.architecture.nodes,
        cache,
      ] as unknown as ProjectDraft["architecture"]["nodes"],
      edges: [
        ...draft.architecture.edges,
        {
          id: "e3",
          sourceNodeId: options.caller,
          sourcePortId: "cache-lookups",
          targetNodeId: "cache",
          targetPortId: "lookups",
          connection: firstEdge?.connection,
        },
      ] as unknown as ProjectDraft["architecture"]["edges"],
    },
    requestClasses: draft.requestClasses.map((entry) =>
      entry.id === options.requestClass
        ? {
            ...entry,
            steps: [
              entry.steps[0],
              { nodeId: "cache", cpuTimeMs: 0.2, diskIops: 0, connectionHoldTimeMs: 0 },
              entry.steps[1],
            ] as unknown as typeof entry.steps,
          }
        : entry,
    ),
  };
}

async function verdictOf(
  challenge: typeof homeBlogChallenge,
  draft: ProjectDraft,
): Promise<string> {
  const judgement = await judgeChallenge(challenge, draft, runner);
  if (judgement.kind !== "judged") {
    return "load-changed";
  }
  return judgement.evaluation.verdict;
}

describe("home blog", () => {
  const start = startChallenge(homeBlogChallenge, "en");

  it("is lost as it starts: the blog server cannot take the busy afternoon", async () => {
    const judgement = await judgeChallenge(homeBlogChallenge, start, runner);
    expect(judgement.kind).toBe("judged");
    if (judgement.kind === "judged") {
      expect(judgement.run.percentiles).toBe("measured");
      expect(judgement.evaluation.verdict).toBe("failed");
      expect(judgement.evaluation.budget.status).toBe("met");
    }
  }, 30_000);

  it("is won with a second core on the blog", async () => {
    expect(
      await verdictOf(homeBlogChallenge, withConfig(start, "blog", { coresPerReplica: 2 })),
    ).toBe("passed");
  }, 30_000);

  it("is not won by buying everything twice: it is fast and over budget", async () => {
    const wasteful = withConfig(withConfig(start, "blog", { coresPerReplica: 4 }), "db", {
      cpuCores: 4,
    });
    const judgement = await judgeChallenge(homeBlogChallenge, wasteful, runner);
    expect(judgement.kind === "judged" && judgement.evaluation.objectives.status).toBe("met");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.status).toBe("violated");
    expect(judgement.kind === "judged" && judgement.evaluation.verdict).toBe("failed");
  }, 30_000);

  it("is not judged when the load was lowered", async () => {
    const easier = {
      ...start,
      workload: start.workload && {
        ...start.workload,
        profile: { kind: "constant" as const, requestsPerSecond: 5 },
      },
    };
    expect(await verdictOf(homeBlogChallenge, easier)).toBe("load-changed");
  });

  it("is judged by the prices of the challenge, whatever the learner set in the Cost tab", async () => {
    const cheating = {
      ...withConfig(start, "blog", { coresPerReplica: 4 }),
      costSettings: {
        catalogId: "generic",
        region: null,
        assumptions: homeBlogChallenge.costSettings.assumptions,
      },
    };
    const judgement = await judgeChallenge(homeBlogChallenge, cheating, runner);
    expect(judgement.kind === "judged" && judgement.evaluation.budget.currency).toBe("USD");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.spent).toBeGreaterThan(160);
  }, 30_000);
});

describe("url shortener", () => {
  const start = startChallenge(urlShortenerChallenge, "en");

  it("is lost as it starts: the database cannot follow the redirects", async () => {
    const judgement = await judgeChallenge(urlShortenerChallenge, start, runner);
    expect(judgement.kind === "judged" && judgement.evaluation.verdict).toBe("failed");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.status).toBe("met");
  }, 30_000);

  it("is won with a cache in front of the database", async () => {
    expect(
      await verdictOf(
        urlShortenerChallenge,
        withCache(start, { caller: "api", requestClass: "redirect", system: "shortener" }),
      ),
    ).toBe("passed");
  }, 30_000);

  it("is not won with a bigger database: it is fast and over budget", async () => {
    const judgement = await judgeChallenge(
      urlShortenerChallenge,
      withConfig(start, "db", { cpuCores: 4 }),
      runner,
    );
    expect(judgement.kind === "judged" && judgement.evaluation.objectives.status).toBe("met");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.status).toBe("violated");
  }, 30_000);
});

describe("tasks API", () => {
  const start = startChallenge(tasksApiChallenge, "en");

  it("is lost as it starts: the connections run out while the cores are free", async () => {
    const judgement = await judgeChallenge(tasksApiChallenge, start, runner);
    expect(judgement.kind === "judged" && judgement.evaluation.verdict).toBe("failed");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.status).toBe("met");
  }, 30_000);

  it("is won by giving the database more connections, which costs nothing", async () => {
    const judgement = await judgeChallenge(
      tasksApiChallenge,
      withConfig(start, "db", { maxConnections: 40 }),
      runner,
    );
    expect(judgement.kind === "judged" && judgement.evaluation.verdict).toBe("passed");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.spent).toBeLessThan(
      tasksApiChallenge.budget.limit,
    );
  }, 30_000);

  it("is not won by buying more servers: they are not the ones waiting", async () => {
    const judgement = await judgeChallenge(
      tasksApiChallenge,
      withConfig(start, "api", { replicas: 4 }),
      runner,
    );
    expect(judgement.kind === "judged" && judgement.evaluation.objectives.status).toBe("violated");
    expect(judgement.kind === "judged" && judgement.evaluation.verdict).toBe("failed");
  }, 30_000);
});

describe("Black Friday", () => {
  const start = startChallenge(blackFridayChallenge, "en");
  const cached = withCache(start, { caller: "web", requestClass: "browse", system: "store" });

  it("is lost as it starts: the database falls behind and requests are turned away", async () => {
    const judgement = await judgeChallenge(blackFridayChallenge, start, runner);
    expect(judgement.kind === "judged" && judgement.evaluation.verdict).toBe("failed");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.status).toBe("met");
  }, 60_000);

  it("is won with a cache that answers the popular items", async () => {
    expect(await verdictOf(blackFridayChallenge, cached)).toBe("passed");
  }, 60_000);

  it("is not won by more web servers: the database is where it stops", async () => {
    const judgement = await judgeChallenge(
      blackFridayChallenge,
      withConfig(start, "web", { replicas: 6 }),
      runner,
    );
    expect(judgement.kind === "judged" && judgement.evaluation.objectives.status).toBe("violated");
  }, 60_000);

  it("is not won with a bigger database: it is fast and over budget", async () => {
    const judgement = await judgeChallenge(
      blackFridayChallenge,
      withConfig(start, "db", { cpuCores: 8 }),
      runner,
    );
    expect(judgement.kind === "judged" && judgement.evaluation.objectives.status).toBe("met");
    expect(judgement.kind === "judged" && judgement.evaluation.budget.status).toBe("violated");
  }, 60_000);
});

describe("a check that cannot be completed", () => {
  const start = startChallenge(homeBlogChallenge, "en");
  const never: ChallengeRunner = {
    run: () => Promise.reject(new Error("The runner must not be called.")),
  };

  it("is not run when it is past the limits, and is not replaced by a lighter one", async () => {
    const huge = {
      ...start,
      workload: start.workload && { ...start.workload, durationMs: 3_600_001 },
    };
    // The load of the challenge is its own: a longer one is first refused for being changed.
    expect((await judgeChallenge(homeBlogChallenge, huge, never)).kind).toBe("load-changed");

    const heavy = {
      ...homeBlogChallenge,
      scenario: {
        ...homeBlogChallenge.scenario,
        workload: homeBlogChallenge.scenario.workload && {
          ...homeBlogChallenge.scenario.workload,
          durationMs: 3_600_001,
        },
      },
    };
    const judgement = await judgeChallenge(heavy, startChallenge(heavy, "en"), never);
    expect(judgement.kind).toBe("refused");
  });

  it("waits for the user when it is heavy, and runs once the user accepts", async () => {
    const heavy = {
      ...homeBlogChallenge,
      scenario: {
        ...homeBlogChallenge.scenario,
        workload: homeBlogChallenge.scenario.workload && {
          ...homeBlogChallenge.scenario.workload,
          profile: { kind: "constant" as const, requestsPerSecond: 2000 },
          durationMs: 120_000,
        },
      },
    };
    const draft = startChallenge(heavy, "en");
    expect((await judgeChallenge(heavy, draft, never)).kind).toBe("needs-confirmation");
    let called = false;
    const spy: ChallengeRunner = {
      run: () => {
        called = true;
        return Promise.reject(new RunIncompleteError("Too many events."));
      },
    };
    const accepted = await judgeChallenge(heavy, draft, spy, { acceptHeavy: true });
    expect(called).toBe(true);
    expect(accepted).toEqual({ kind: "incomplete", message: "Too many events." });
  });

  it("is incomplete, never passed, when the engine stops on a limit", async () => {
    const stopped: ChallengeRunner = {
      run: () => Promise.reject(new RunIncompleteError("The event budget was exceeded.")),
    };
    const judgement = await judgeChallenge(homeBlogChallenge, start, stopped);
    expect(judgement).toEqual({
      kind: "incomplete",
      message: "The event budget was exceeded.",
    });
  });

  it("does not hide a failure that is not a limit", async () => {
    const broken: ChallengeRunner = { run: () => Promise.reject(new Error("The worker failed.")) };
    await expect(judgeChallenge(homeBlogChallenge, start, broken)).rejects.toThrow(
      "The worker failed.",
    );
  });
});
