import type { EditorCommand } from "../editor-commands";
import { calculateLayeredLayout, type LayoutMetrics } from "./layered-layout";

/** Rearranges every node of the diagram automatically. */
export function createAutoLayoutCommand(metrics: LayoutMetrics): EditorCommand {
  return {
    label: "Arrange automatically",
    apply: (draft) => ({
      ...draft,
      layout: {
        ...draft.layout,
        nodePositions: {
          ...draft.layout.nodePositions,
          ...calculateLayeredLayout(draft.architecture, metrics),
        },
      },
    }),
  };
}
