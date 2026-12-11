/**
 * Finds one directed cycle, if any, in a graph given as `[from, to]` pairs.
 * Returns the identifiers along the cycle (first one repeated at the end), or undefined.
 */
export function findDirectedCycle(
  connections: readonly (readonly [from: string, to: string])[],
): readonly string[] | undefined {
  const successorsByNode = new Map<string, string[]>();
  for (const [from, to] of connections) {
    successorsByNode.set(from, [...(successorsByNode.get(from) ?? []), to]);
  }

  const finishedNodes = new Set<string>();

  function visit(node: string, pathSoFar: readonly string[]): readonly string[] | undefined {
    const indexInPath = pathSoFar.indexOf(node);
    if (indexInPath !== -1) {
      return [...pathSoFar.slice(indexInPath), node];
    }
    if (finishedNodes.has(node)) {
      return undefined;
    }

    for (const successor of successorsByNode.get(node) ?? []) {
      const cycle = visit(successor, [...pathSoFar, node]);
      if (cycle !== undefined) {
        return cycle;
      }
    }
    finishedNodes.add(node);
    return undefined;
  }

  for (const node of successorsByNode.keys()) {
    const cycle = visit(node, []);
    if (cycle !== undefined) {
      return cycle;
    }
  }
  return undefined;
}
