import { MAX_SAVED_SCENARIOS } from "@scalelab/domain";

/** Scenarios a project keeps at most: a file with more is refused, so that it stays a file. */
export const MAX_SCENARIOS = MAX_SAVED_SCENARIOS;

/** A name for a copy that no other scenario has. */
export function uniqueScenarioName(
  base: string,
  scenarios: readonly { readonly name: string }[],
): string {
  const names = new Set(scenarios.map((entry) => entry.name));
  if (!names.has(base)) {
    return base;
  }
  for (let n = 2; ; n += 1) {
    const candidate = `${base} (${String(n)})`;
    if (!names.has(candidate)) {
      return candidate;
    }
  }
}
