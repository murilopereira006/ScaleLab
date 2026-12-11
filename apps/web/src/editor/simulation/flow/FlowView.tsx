import type { HybridFrame } from "@scalelab/hybrid-engine";
import { Suspense, lazy, useId, useMemo, useState } from "react";
import { useI18n } from "../../../i18n";
import type { SimulationStatus } from "../../../simulation";
import { FlowTextAlternative } from "./FlowTextAlternative";
import { edgeFlows, type FlowEdge, type FlowNode, type Point } from "./flow-graph";
import { summarizeFlow } from "./flow-summary";
import type { ParticleStats } from "./PixiFlowCanvas";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

const PixiFlowCanvas = lazy(() => import("./PixiFlowCanvas"));

interface FlowViewProps {
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly FlowEdge[];
  readonly positions: Readonly<Record<string, Point | undefined>>;
  readonly status: SimulationStatus;
  readonly speed: number;
  /** The latest step of the run, or undefined before there is one. */
  readonly frame: HybridFrame | undefined;
  /** Nodes that are down now. */
  readonly downNodeIds: readonly string[];
}

/**
 * Particles crossing the connections, in proportion to the flow. The user's preference for
 * reduced motion turns the particles off and leaves the same figures as text.
 */
export function FlowView({
  nodes,
  edges,
  positions,
  status,
  speed,
  frame,
  downNodeIds,
}: FlowViewProps) {
  const { t, formatNumber } = useI18n();
  const reducedMotion = usePrefersReducedMotion();
  const [stats, setStats] = useState<ParticleStats>({ particles: 0, requestsPerParticle: 1 });
  const [unavailable, setUnavailable] = useState(false);
  const flows = useMemo(() => edgeFlows(frame, edges), [frame, edges]);
  const descriptionId = useId();
  const summary = summarizeFlow(nodes, edges, frame, flows, downNodeIds);
  const playing = status === "running" || status === "paused";
  const nameOf = (id: string) => nodes.find((node) => node.id === id)?.name ?? id;

  const flowList = (
    <ul className="text-sm">
      {edges.map((edge) => (
        <li key={edge.id}>
          {t("sim.flow.edge", {
            from: nameOf(edge.from),
            to: nameOf(edge.to),
            rate: formatNumber(flows[edge.id] ?? 0, { maximumFractionDigits: 1 }),
          })}
          {downNodeIds.includes(edge.to) || downNodeIds.includes(edge.from)
            ? ` (${t("sim.saturation.down")})`
            : null}
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-labelledby="sim-flow-heading" className="flex flex-col gap-2">
      <h3 id="sim-flow-heading" className="font-semibold">
        {t("sim.flow.heading")}
      </h3>
      {reducedMotion || unavailable ? (
        <>
          <p className="text-content-muted">
            {t(reducedMotion ? "sim.flow.reducedMotion" : "sim.flow.unavailable")}
          </p>
          {flowList}
        </>
      ) : (
        <>
          <Suspense fallback={<p className="text-content-muted">{t("sim.chart.loading")}</p>}>
            <PixiFlowCanvas
              nodes={nodes}
              edges={edges}
              positions={positions}
              flows={status === "running" || status === "paused" ? flows : {}}
              speed={speed}
              frozen={status === "paused"}
              downNodeIds={downNodeIds}
              ariaLabel={t("sim.flow.alt")}
              describedBy={descriptionId}
              onStats={setStats}
              onUnavailable={() => {
                setUnavailable(true);
              }}
            />
          </Suspense>
          <p className="text-sm text-content-muted">
            {playing
              ? t("sim.flow.sampling", {
                  particles: stats.particles,
                  requests: formatNumber(stats.requestsPerParticle, { maximumFractionDigits: 1 }),
                })
              : t("sim.flow.idle")}
          </p>
        </>
      )}
      {frame === undefined ? null : <FlowTextAlternative id={descriptionId} summary={summary} />}
    </section>
  );
}
