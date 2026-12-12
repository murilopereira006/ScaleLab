import type { ProjectDraft } from "@scalelab/application";
import type { Challenge } from "./challenge";

/** What of the load of a challenge the learner changed. */
export type LoadChange = "workload" | "seed" | "request-classes" | "timeouts";

/**
 * What in the project differs from the challenge in the part that is not the learner's to
 * change: the load that is thrown at the architecture, the seed that makes it repeatable and the
 * request classes that exist, with the time each client waits. The architecture, the settings of
 * its components and the steps of the request classes are free. A result for a project that
 * changed the load does not say whether the challenge was met, so it is not graded as if it did.
 */
export function loadChangesOf(challenge: Challenge, draft: ProjectDraft): readonly LoadChange[] {
  const changes: LoadChange[] = [];
  const own = challenge.scenario;
  if (JSON.stringify(draft.workload) !== JSON.stringify(own.workload)) {
    changes.push("workload");
  }
  if (draft.seed !== own.seed) {
    changes.push("seed");
  }
  const ids = (project: ProjectDraft) => project.requestClasses.map((entry) => entry.id).sort();
  if (JSON.stringify(ids(draft)) !== JSON.stringify(ids(own))) {
    changes.push("request-classes");
  } else if (
    own.requestClasses.some(
      (entry) =>
        draft.requestClasses.find((candidate) => candidate.id === entry.id)?.clientTimeoutMs !==
        entry.clientTimeoutMs,
    )
  ) {
    changes.push("timeouts");
  }
  return changes;
}
