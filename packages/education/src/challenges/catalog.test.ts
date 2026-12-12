import { describe, expect, it } from "vitest";
import { CHALLENGES, createChallengeRegistry } from "./catalog";

describe("the challenges that come with ScaleLab", () => {
  it("are the four the plan names, easiest first", () => {
    expect(CHALLENGES.map((challenge) => challenge.id)).toEqual([
      "home-blog",
      "url-shortener",
      "tasks-api",
      "black-friday",
    ]);
    expect(createChallengeRegistry().list()).toHaveLength(4);
  });

  it("each has a brief and hints in both languages, goals on latency and errors, and a budget", () => {
    for (const challenge of CHALLENGES) {
      expect(challenge.story.en).not.toBe(challenge.story["pt-BR"]);
      expect(challenge.hints.length).toBeGreaterThanOrEqual(3);
      for (const hint of challenge.hints) {
        expect(hint.en).not.toBe(hint["pt-BR"]);
      }
      expect(JSON.stringify(challenge.objectives)).toContain("latency-p95-ms");
      expect(JSON.stringify(challenge.objectives)).toContain("error-ratio");
      expect(challenge.budget.limit).toBeGreaterThan(0);
      expect(challenge.costSettings.catalogId).toBe("aws-us-east-1");
    }
  });

  it("start from a complete project, with their own load and seed", () => {
    for (const challenge of CHALLENGES) {
      expect(challenge.scenario.workload).not.toBeNull();
      expect(challenge.scenario.requestClasses.length).toBeGreaterThan(0);
      expect(challenge.scenario.architecture.nodes.length).toBeGreaterThan(1);
    }
  });
});
