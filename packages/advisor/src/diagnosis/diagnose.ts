import type { DiagnosisContext } from "./context";
import { SEVERITIES, type Diagnosis, type DiagnosisRule } from "./diagnosis";
import {
  ConnectionPoolRule,
  GrowingQueueRule,
  HighCpuRule,
  IdleCostRule,
  ReadHeavyDatabaseRule,
  RetryStormRule,
  SinglePointOfFailureRule,
} from "./rules";

/** The rules of the advisor, in the order of the chain. */
export function createDiagnosisChain(): DiagnosisRule {
  const first = new HighCpuRule();
  first
    .then(new ReadHeavyDatabaseRule())
    .then(new ConnectionPoolRule())
    .then(new GrowingQueueRule())
    .then(new RetryStormRule())
    .then(new SinglePointOfFailureRule())
    .then(new IdleCostRule());
  return first;
}

/**
 * What is wrong with the architecture, most serious first and, among equals, in a fixed order
 * (by component and by rule), so that the same context always gives the same list.
 */
export function diagnose(context: DiagnosisContext): readonly Diagnosis[] {
  return [...createDiagnosisChain().handle(context)].sort(
    (a, b) =>
      SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity) ||
      a.nodeId.localeCompare(b.nodeId) ||
      a.rule.localeCompare(b.rule),
  );
}
