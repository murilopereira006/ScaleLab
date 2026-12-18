import { useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../../motion";
import { isAtLimit } from "./at-limit";
import { ComponentNode } from "./ComponentNode";
import type { ComponentFlowNode as ComponentFlowNodeType } from "./component-node.types";

/** Longer than the card's transition back to its size. */
const GROW_SETTLE_MS = 260;

/** Container: adapts React Flow's node props to the presentational component. */
export function ComponentFlowNode({ id, data, selected }: NodeProps<ComponentFlowNodeType>) {
  const isMotionReduced = usePrefersReducedMotion();
  const updateNodeInternals = useUpdateNodeInternals();
  const isGrown = isAtLimit(data.live);
  const wasGrown = useRef(false);

  // A card at its limit is drawn larger. Once it has settled back to its size, the connections
  // are measured again, so that a measurement taken while it was large does not linger.
  useEffect(() => {
    if (isGrown || !wasGrown.current) {
      wasGrown.current = isGrown;
      return;
    }
    wasGrown.current = false;
    const settled = window.setTimeout(() => {
      updateNodeInternals(id);
    }, GROW_SETTLE_MS);
    return () => {
      window.clearTimeout(settled);
    };
  }, [id, isGrown, updateNodeInternals]);

  return <ComponentNode data={data} isSelected={selected} isMotionReduced={isMotionReduced} />;
}
