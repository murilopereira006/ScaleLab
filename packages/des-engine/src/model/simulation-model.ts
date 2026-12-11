import {
  GraphIndex,
  ValidationError,
  buildCallTree,
  validateSimulationInput,
  type CallTreeStep,
  type SimulationInput,
  type SimulationNode,
} from "@scalelab/simulation-core";

/** A request class with the call structure of its path worked out. */
export interface ClassModel {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly clientTimeoutMs: number;
  readonly steps: SimulationInput["requestClasses"][number]["steps"];
  /** Who calls whom: step `i` is called by step `tree[i].parentIndex`. */
  readonly tree: readonly CallTreeStep[];
  /** For each step, the steps it calls, in the order of the path. */
  readonly children: readonly (readonly number[])[];
}

/** The input of a run, checked and indexed once so that the run itself only looks things up. */
export interface SimulationModel {
  readonly input: SimulationInput;
  readonly graph: GraphIndex;
  readonly nodesById: ReadonlyMap<string, SimulationNode>;
  readonly classes: readonly ClassModel[];
}

/**
 * @throws ValidationError when the input refers to things that do not exist.
 */
export function buildSimulationModel(input: SimulationInput): SimulationModel {
  const issues = validateSimulationInput(input);
  if (issues.length > 0) {
    throw new ValidationError("The simulation input is inconsistent", issues);
  }
  const graph = new GraphIndex(input);
  const clientNodeIds = input.nodes
    .filter((node) => node.kind === "traffic-generator")
    .map((node) => node.id);

  const classes = input.requestClasses.map((requestClass, index): ClassModel => {
    const tree = buildCallTree(requestClass.steps, graph, clientNodeIds);
    const children = tree.map(() => [] as number[]);
    for (const step of tree) {
      if (step.parentIndex !== null) {
        children[step.parentIndex]?.push(step.index);
      }
    }
    return {
      index,
      id: requestClass.id,
      name: requestClass.name,
      clientTimeoutMs: requestClass.clientTimeoutMs,
      steps: requestClass.steps,
      tree,
      children,
    };
  });

  return {
    input,
    graph,
    nodesById: new Map(input.nodes.map((node) => [node.id, node] as const)),
    classes,
  };
}
