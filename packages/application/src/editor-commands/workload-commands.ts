import {
  MAX_SEED,
  requestClassIdSchema,
  workloadProfileSchema,
  type ArrivalModel,
  type WorkloadProfile,
} from "@scalelab/domain";
import type { ProjectDraft } from "../project-draft";
import type { EditorCommand } from "./editor-command";

const DEFAULT_REQUESTS_PER_SECOND = 100;
const DEFAULT_DURATION_MS = 60_000;
const MINIMUM_PERIOD_MS = 1000;

type DraftWorkload = NonNullable<ProjectDraft["workload"]>;

export type WorkloadProfileKind = WorkloadProfile["kind"];

/** The rate a profile starts at, used to keep the load comparable when its shape changes. */
function readBaseRate(profile: WorkloadProfile): number {
  switch (profile.kind) {
    case "constant":
      return profile.requestsPerSecond;
    case "ramp":
      return profile.startRequestsPerSecond;
    case "spike":
    case "burst":
      return profile.baseRequestsPerSecond;
  }
}

/** A sensible profile of the given shape around a base rate and a workload duration. */
export function createProfileOfKind(
  kind: WorkloadProfileKind,
  baseRate: number,
  durationMs: number,
): WorkloadProfile {
  switch (kind) {
    case "constant":
      return { kind, requestsPerSecond: baseRate };
    case "ramp":
      return { kind, startRequestsPerSecond: baseRate, endRequestsPerSecond: baseRate * 2 };
    case "spike":
      return {
        kind,
        baseRequestsPerSecond: baseRate,
        peakRequestsPerSecond: baseRate * 5,
        spikeStartMs: Math.floor(durationMs * 0.4),
        spikeDurationMs: Math.max(1, Math.floor(durationMs * 0.1)),
      };
    case "burst": {
      const burstPeriodMs = Math.max(MINIMUM_PERIOD_MS, Math.floor(durationMs / 6));
      return {
        kind,
        baseRequestsPerSecond: baseRate,
        burstRequestsPerSecond: baseRate * 3,
        burstPeriodMs,
        burstDurationMs: Math.max(1, Math.floor(burstPeriodMs / 5)),
      };
    }
  }
}

function updateWorkload(
  draft: ProjectDraft,
  update: (workload: DraftWorkload) => DraftWorkload,
): ProjectDraft {
  return draft.workload === null ? draft : { ...draft, workload: update(draft.workload) };
}

/** Starts a workload: constant load, every existing request class with the same weight. */
export function createCreateWorkloadCommand(): EditorCommand {
  return {
    label: "Create workload",
    apply: (draft) => ({
      ...draft,
      workload: {
        profile: createProfileOfKind("constant", DEFAULT_REQUESTS_PER_SECOND, DEFAULT_DURATION_MS),
        durationMs: DEFAULT_DURATION_MS,
        classMix: draft.requestClasses.map((requestClass) => ({
          requestClassId: requestClass.id,
          weight: 1,
        })),
        arrivalModel: "poisson",
      },
    }),
  };
}

export function createChangeWorkloadProfileKindCommand(kind: WorkloadProfileKind): EditorCommand {
  return {
    label: "Change load shape",
    apply: (draft) =>
      updateWorkload(draft, (workload) => ({
        ...workload,
        profile: createProfileOfKind(kind, readBaseRate(workload.profile), workload.durationMs),
      })),
  };
}

/**
 * Changes numeric parameters of the current profile. A patch that the profile schema rejects
 * leaves the workload unchanged, so the document can never hold a malformed profile.
 */
export function createUpdateWorkloadProfileCommand(
  patch: Readonly<Record<string, number>>,
): EditorCommand {
  return {
    label: "Edit load parameters",
    coalesceKey: `workload-profile:${Object.keys(patch).join(",")}`,
    apply: (draft) =>
      updateWorkload(draft, (workload) => {
        const merged = workloadProfileSchema.safeParse({ ...workload.profile, ...patch });
        return merged.success ? { ...workload, profile: merged.data } : workload;
      }),
  };
}

export function createUpdateWorkloadCommand(patch: {
  readonly durationMs?: number;
  readonly arrivalModel?: ArrivalModel;
}): EditorCommand {
  return {
    label: "Edit workload",
    coalesceKey: `workload:${Object.keys(patch).join(",")}`,
    apply: (draft) =>
      updateWorkload(draft, (workload) => ({
        ...workload,
        ...(patch.durationMs === undefined ? {} : { durationMs: patch.durationMs }),
        ...(patch.arrivalModel === undefined ? {} : { arrivalModel: patch.arrivalModel }),
      })),
  };
}

export interface ClassMixEntry {
  readonly requestClassId: string;
  readonly weight: number;
}

export function createSetClassMixCommand(entries: readonly ClassMixEntry[]): EditorCommand {
  return {
    label: "Edit request mix",
    apply: (draft) =>
      updateWorkload(draft, (workload) => ({
        ...workload,
        classMix: entries.map((entry) => ({
          requestClassId: requestClassIdSchema.parse(entry.requestClassId),
          weight: entry.weight,
        })),
      })),
  };
}

/** Seeds outside the supported range are ignored. */
export function createSetSeedCommand(seed: number): EditorCommand {
  return {
    label: "Change seed",
    coalesceKey: "seed",
    apply: (draft) =>
      Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED ? { ...draft, seed } : draft,
  };
}
