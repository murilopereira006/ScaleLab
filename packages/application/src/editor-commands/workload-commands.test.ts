import { workloadSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft } from "../project-draft";
import { createAddRequestClassCommand } from "./request-class-commands";
import {
  createChangeWorkloadProfileKindCommand,
  createCreateWorkloadCommand,
  createProfileOfKind,
  createSetClassMixCommand,
  createSetSeedCommand,
  createUpdateWorkloadCommand,
  createUpdateWorkloadProfileCommand,
} from "./workload-commands";

const withClasses = () => {
  const add = createAddRequestClassCommand();
  return add.apply(add.apply(createEmptyProjectDraft()));
};

describe("createProfileOfKind", () => {
  it.each(["constant", "ramp", "spike", "burst"] as const)(
    "produces a profile of kind %s that fits a 60 second workload",
    (kind) => {
      const workload = {
        profile: createProfileOfKind(kind, 100, 60_000),
        durationMs: 60_000,
        classMix: [{ requestClassId: "read", weight: 1 }],
        arrivalModel: "poisson",
      };

      expect(workloadSchema.safeParse(workload).success).toBe(true);
    },
  );
});

describe("workload commands", () => {
  it("creates a constant workload mixing every request class equally", () => {
    const draft = createCreateWorkloadCommand().apply(withClasses());

    expect(draft.workload?.profile).toEqual({ kind: "constant", requestsPerSecond: 100 });
    expect(draft.workload?.classMix.map((share) => share.requestClassId)).toEqual([
      "request-class-1",
      "request-class-2",
    ]);
  });

  it("does nothing to a missing workload", () => {
    const draft = createEmptyProjectDraft();

    expect(createUpdateWorkloadCommand({ durationMs: 5 }).apply(draft)).toBe(draft);
  });

  it("keeps the base rate when the load shape changes", () => {
    const created = createCreateWorkloadCommand().apply(withClasses());

    const ramp = createChangeWorkloadProfileKindCommand("ramp").apply(created);
    const spike = createChangeWorkloadProfileKindCommand("spike").apply(ramp);

    expect(ramp.workload?.profile).toMatchObject({ kind: "ramp", startRequestsPerSecond: 100 });
    expect(spike.workload?.profile).toMatchObject({ kind: "spike", baseRequestsPerSecond: 100 });
  });

  it("updates parameters of the profile", () => {
    const created = createCreateWorkloadCommand().apply(withClasses());

    const draft = createUpdateWorkloadProfileCommand({ requestsPerSecond: 250 }).apply(created);

    expect(draft.workload?.profile).toEqual({ kind: "constant", requestsPerSecond: 250 });
  });

  it("rejects a parameter the profile schema does not accept", () => {
    const created = createCreateWorkloadCommand().apply(withClasses());

    const draft = createUpdateWorkloadProfileCommand({ requestsPerSecond: -4 }).apply(created);

    expect(draft.workload).toBe(created.workload);
  });

  it("changes the duration and the arrival model", () => {
    const created = createCreateWorkloadCommand().apply(withClasses());

    const draft = createUpdateWorkloadCommand({
      durationMs: 120_000,
      arrivalModel: "deterministic",
    }).apply(created);

    expect(draft.workload).toMatchObject({ durationMs: 120_000, arrivalModel: "deterministic" });
  });

  it("replaces the request mix", () => {
    const created = createCreateWorkloadCommand().apply(withClasses());

    const draft = createSetClassMixCommand([
      { requestClassId: "request-class-2", weight: 3 },
    ]).apply(created);

    expect(draft.workload?.classMix).toEqual([{ requestClassId: "request-class-2", weight: 3 }]);
  });

  it("accepts valid seeds and ignores invalid ones", () => {
    const draft = createEmptyProjectDraft();

    expect(createSetSeedCommand(42).apply(draft).seed).toBe(42);
    expect(createSetSeedCommand(-1).apply(draft)).toBe(draft);
    expect(createSetSeedCommand(1.5).apply(draft)).toBe(draft);
  });
});
