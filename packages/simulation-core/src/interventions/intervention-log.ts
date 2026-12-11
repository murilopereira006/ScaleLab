import type { Intervention, ValidationIssue } from "@scalelab/domain";
import type { SimulationInput } from "../contracts";

/**
 * The changes made to a run while it goes on, in the order they take effect. A run is described
 * completely by its seed and this log: the same pair gives the same result. Entries are ordered
 * by virtual time, and entries at the same time keep the order they were added in, so there is
 * never a tie to break by chance. The log is never changed: adding an entry gives a new log.
 */
export class InterventionLog {
  private constructor(private readonly sorted: readonly Intervention[]) {}

  static readonly empty = new InterventionLog([]);

  /** Builds a log from entries in any order. */
  static from(interventions: readonly Intervention[]): InterventionLog {
    const indexed = interventions.map((intervention, index) => ({ intervention, index }));
    indexed.sort(
      (a, b) =>
        a.intervention.atVirtualTimeMs - b.intervention.atVirtualTimeMs || a.index - b.index,
    );
    return new InterventionLog(indexed.map((entry) => entry.intervention));
  }

  get entries(): readonly Intervention[] {
    return this.sorted;
  }

  get size(): number {
    return this.sorted.length;
  }

  /** A new log with the entry added after those that are at the same time. */
  append(intervention: Intervention): InterventionLog {
    return InterventionLog.from([...this.sorted, intervention]);
  }

  /** The entries with `afterMs < time <= untilMs`, in the order they take effect. */
  between(afterMs: number, untilMs: number): readonly Intervention[] {
    return this.sorted.filter(
      (entry) => entry.atVirtualTimeMs > afterMs && entry.atVirtualTimeMs <= untilMs,
    );
  }

  /** The entries at or before `untilMs`. */
  upTo(untilMs: number): readonly Intervention[] {
    return this.sorted.filter((entry) => entry.atVirtualTimeMs <= untilMs);
  }
}

/** Checks that every entry of the log can be applied to this architecture. It never throws. */
export function validateInterventions(
  input: Pick<SimulationInput, "nodes">,
  log: InterventionLog,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  log.entries.forEach((entry, index) => {
    const path = ["interventions", index];
    if (seen.has(entry.id)) {
      issues.push({
        code: "DUPLICATE_INTERVENTION",
        message: `The intervention "${entry.id}" appears more than once.`,
        path,
        params: { id: entry.id },
      });
    }
    seen.add(entry.id);
    const node = input.nodes.find((candidate) => candidate.id === entry.action.nodeId);
    if (node === undefined) {
      issues.push({
        code: "UNKNOWN_INTERVENTION_NODE",
        message: `The intervention "${entry.id}" refers to the unknown node "${entry.action.nodeId}".`,
        path,
        params: { id: entry.id, node: entry.action.nodeId },
      });
      return;
    }
    if (
      entry.action.kind === "scale-node-replicas" &&
      node.kind !== "application-server" &&
      node.kind !== "worker"
    ) {
      issues.push({
        code: "NODE_CANNOT_BE_SCALED",
        message: `The node "${node.id}" has no replicas to scale.`,
        path,
        params: { id: entry.id, node: node.id },
      });
    }
  });
  return issues;
}

/**
 * The architecture after the scaling entries of the log up to `untilMs`. Failures and recoveries
 * are not part of the architecture, so they leave it as it is.
 */
export function applyScaling(
  input: SimulationInput,
  log: InterventionLog,
  untilMs: number,
): SimulationInput {
  const replicas = new Map<string, number>();
  for (const entry of log.upTo(untilMs)) {
    if (entry.action.kind === "scale-node-replicas") {
      replicas.set(entry.action.nodeId, entry.action.replicas);
    }
  }
  if (replicas.size === 0) {
    return input;
  }
  return {
    ...input,
    nodes: input.nodes.map((node) => {
      const scaled = replicas.get(node.id);
      return scaled !== undefined && (node.kind === "application-server" || node.kind === "worker")
        ? { ...node, replicas: scaled }
        : node;
    }),
  };
}
