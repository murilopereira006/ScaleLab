import type { Intervention } from "@scalelab/simulation-core";
import type { Translate } from "../../i18n/message-types";

/** A sentence for an intervention, with the node by its name and the time in virtual seconds. */
export function describeIntervention(
  intervention: Intervention,
  atSeconds: string,
  nameOfNode: (nodeId: string) => string,
  t: Translate,
): string {
  const action = intervention.action;
  const node = nameOfNode(action.nodeId);
  switch (action.kind) {
    case "fail-node":
      return t("sim.intervention.fail", { node, time: atSeconds });
    case "recover-node":
      return t("sim.intervention.recover", { node, time: atSeconds });
    case "scale-node-replicas":
      return t("sim.intervention.scale", { node, replicas: action.replicas, time: atSeconds });
    case "add-cache":
      return t("sim.intervention.addCache", {
        node: action.name,
        backend: nameOfNode(action.beforeNodeId),
        time: atSeconds,
      });
  }
}
