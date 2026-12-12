import { z } from "zod";
import { architectureSchema } from "../architecture";
import { requestClassSchema } from "../request-class";
import { workloadSchema } from "../workload";
import { interventionSchema } from "./intervention";

/** Seeds are unsigned 32-bit integers, the range accepted by the seeded random streams. */
export const MAX_SEED = 0xffff_ffff;

export const scenarioSchema = z
  .object({
    architecture: architectureSchema,
    requestClasses: z.array(requestClassSchema).min(1).readonly(),
    workload: workloadSchema,
    seed: z.number().int().min(0).max(MAX_SEED),
    interventions: z.array(interventionSchema).readonly().default([]),
  })
  .readonly()
  .superRefine((scenario, context) => {
    const requestClassIds = new Set(scenario.requestClasses.map((requestClass) => requestClass.id));
    if (requestClassIds.size !== scenario.requestClasses.length) {
      context.addIssue({
        code: "custom",
        path: ["requestClasses"],
        message: "Request class identifiers must be unique",
      });
    }

    scenario.workload.classMix.forEach((share, index) => {
      if (!requestClassIds.has(share.requestClassId)) {
        context.addIssue({
          code: "custom",
          path: ["workload", "classMix", index, "requestClassId"],
          message: `Unknown request class "${share.requestClassId}"`,
        });
      }
    });

    // Nodes that exist at each point of the log: the architecture, plus the caches added so far.
    const nodeIds = new Set<string>(scenario.architecture.nodes.map((node) => node.id));
    const interventionIds = new Set<string>();
    let previousTimeMs = 0;
    scenario.interventions.forEach((intervention, index) => {
      const action = intervention.action;
      if (action.kind === "add-cache") {
        if (nodeIds.has(action.nodeId)) {
          context.addIssue({
            code: "custom",
            path: ["interventions", index, "action", "nodeId"],
            message: `The node "${action.nodeId}" already exists`,
          });
        }
        for (const field of ["afterNodeId", "beforeNodeId"] as const) {
          if (!nodeIds.has(action[field])) {
            context.addIssue({
              code: "custom",
              path: ["interventions", index, "action", field],
              message: `Unknown node "${action[field]}"`,
            });
          }
        }
        if (action.afterNodeId === action.beforeNodeId) {
          context.addIssue({
            code: "custom",
            path: ["interventions", index, "action", "beforeNodeId"],
            message: "The cache must stand between two different nodes",
          });
        }
        nodeIds.add(action.nodeId);
      } else if (!nodeIds.has(action.nodeId)) {
        context.addIssue({
          code: "custom",
          path: ["interventions", index, "action", "nodeId"],
          message: `Unknown node "${action.nodeId}"`,
        });
      }
      if (interventionIds.has(intervention.id)) {
        context.addIssue({
          code: "custom",
          path: ["interventions", index, "id"],
          message: `Duplicate intervention "${intervention.id}"`,
        });
      }
      interventionIds.add(intervention.id);

      if (intervention.atVirtualTimeMs < previousTimeMs) {
        context.addIssue({
          code: "custom",
          path: ["interventions", index, "atVirtualTimeMs"],
          message: "Interventions must be ordered by virtual time",
        });
      }
      previousTimeMs = intervention.atVirtualTimeMs;

      if (intervention.atVirtualTimeMs > scenario.workload.durationMs) {
        context.addIssue({
          code: "custom",
          path: ["interventions", index, "atVirtualTimeMs"],
          message: "An intervention cannot happen after the workload ends",
        });
      }
    });
  });
export type Scenario = z.infer<typeof scenarioSchema>;
