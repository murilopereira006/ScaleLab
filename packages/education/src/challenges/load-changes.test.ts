import { describe, expect, it } from "vitest";
import { homeBlogChallenge } from "./home-blog";
import { loadChangesOf } from "./load-changes";
import { startChallenge } from "./challenge";

const start = () => startChallenge(homeBlogChallenge, "en");

describe("the load of a challenge", () => {
  it("is unchanged when the learner only changes the architecture", () => {
    const draft = start();
    const edited = {
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) =>
          node.id === "blog" ? { ...node, config: { ...node.config, coresPerReplica: 4 } } : node,
        ),
      },
    };
    expect(loadChangesOf(homeBlogChallenge, edited)).toEqual([]);
  });

  it("is noticed when the workload, the seed, the classes or the timeouts change", () => {
    const draft = start();
    const [first] = draft.requestClasses;
    expect(first).toBeDefined();
    expect(
      loadChangesOf(homeBlogChallenge, {
        ...draft,
        workload: draft.workload && {
          ...draft.workload,
          profile: { kind: "constant", requestsPerSecond: 1 },
        },
      }),
    ).toEqual(["workload"]);
    expect(loadChangesOf(homeBlogChallenge, { ...draft, seed: draft.seed + 1 })).toEqual(["seed"]);
    expect(loadChangesOf(homeBlogChallenge, { ...draft, requestClasses: [] })).toEqual([
      "request-classes",
    ]);
    expect(
      loadChangesOf(homeBlogChallenge, {
        ...draft,
        requestClasses: draft.requestClasses.map((entry) => ({
          ...entry,
          clientTimeoutMs: 60_000,
        })),
      }),
    ).toEqual(["timeouts"]);
  });
});
