import type { DiagnosisContext } from "./context";

export const SEVERITIES = ["info", "warning", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** A figure that supports a diagnosis, by the name of the metric and with its unit. */
export interface Evidence {
  readonly metric: string;
  readonly value: number;
  readonly unit: "ratio" | "ms" | "per-second" | "count" | "cost";
  /** The component the figure is about, when it is about one. */
  readonly nodeId?: string;
}

/** What a rule found, with the figures behind it. Texts are made from `rule` and `cause` by the interface. */
export interface Diagnosis {
  /** The rule that found it. */
  readonly rule: string;
  /** What is wrong, as a stable code. */
  readonly cause: string;
  readonly severity: Severity;
  /** The component it is about. */
  readonly nodeId: string;
  /** The connection it is about, when it is about one. */
  readonly edgeId?: string;
  readonly evidence: readonly Evidence[];
}

/**
 * A link of the chain: it looks at the context, adds what it finds and passes the context on to
 * the next link, whether it found anything or not.
 */
export abstract class DiagnosisRule {
  private successor: DiagnosisRule | null = null;

  constructor(readonly id: string) {}

  /** Puts a rule after this one and returns it, so that a chain can be written in a line. */
  then(next: DiagnosisRule): DiagnosisRule {
    this.successor = next;
    return next;
  }

  handle(context: DiagnosisContext, found: readonly Diagnosis[] = []): readonly Diagnosis[] {
    const mine = this.diagnose(context);
    return this.successor === null
      ? [...found, ...mine]
      : this.successor.handle(context, [...found, ...mine]);
  }

  protected abstract diagnose(context: DiagnosisContext): readonly Diagnosis[];
}
