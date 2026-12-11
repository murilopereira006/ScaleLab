import type { AnalyticalResult } from "@scalelab/analytical-engine";
import type { SimulationInput } from "@scalelab/simulation-core";

/** Messages the page sends to the analytical worker. */
export interface AnalyzeRequest {
  readonly type: "analyze";
  /** Identifies the request, so a reply can be matched to it and stale replies ignored. */
  readonly requestId: number;
  readonly input: SimulationInput;
}

/** Why an analysis failed, in a form that can cross the worker boundary. */
export interface AnalysisFailure {
  readonly kind: "validation" | "execution" | "unexpected";
  readonly message: string;
  /** For validation failures: the problems found, with the values their messages cite. */
  readonly issues: readonly {
    readonly code: string;
    readonly message: string;
    readonly params?: Readonly<Record<string, string | number>> | undefined;
  }[];
}

/** Messages the worker sends back. */
export type AnalyzeResponse =
  | { readonly type: "result"; readonly requestId: number; readonly result: AnalyticalResult }
  | { readonly type: "error"; readonly requestId: number; readonly failure: AnalysisFailure };
