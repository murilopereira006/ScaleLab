// PixiJS builds some of its shader code with `new Function`, which the content security policy
// forbids. This import replaces that code with versions that do not need it.
import "pixi.js/unsafe-eval";
import { Application, Graphics, Text } from "pixi.js";
import { useEffect, useRef, useState } from "react";
import { placeNodes, type FlowEdge, type FlowNode, type Point } from "./flow-graph";
import { ParticleSystem } from "./particles";

export interface ParticleStats {
  readonly particles: number;
  readonly requestsPerParticle: number;
}

interface PixiFlowCanvasProps {
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly FlowEdge[];
  readonly positions: Readonly<Record<string, Point | undefined>>;
  /** Requests per virtual second on each connection. Empty lets the particles drain. */
  readonly flows: Readonly<Record<string, number>>;
  /** Virtual milliseconds per real millisecond of the playback. */
  readonly speed: number;
  /** Freezes the particles in place (the run is paused). */
  readonly frozen: boolean;
  /** Nodes that are down: crossed out on the canvas, a sign beyond color. */
  readonly downNodeIds: readonly string[];
  readonly ariaLabel: string;
  /** Id of the element that describes the canvas in text. */
  readonly describedBy: string;
  readonly onStats: (stats: ParticleStats) => void;
  /** Called when the graphics could not start (for example without WebGL). */
  readonly onUnavailable: () => void;
}

const NODE_WIDTH = 96;
const NODE_HEIGHT = 36;
const STATS_INTERVAL_MS = 250;

/**
 * The request-flow canvas, drawn with PixiJS. It is a separate module so that the library loads
 * only when a simulation is shown. It reads the latest rates from props through refs, so the
 * animation never goes through React state and never touches the simulation.
 */
/** A rectangle drawn with dashes, for what is not part of the project. */
function drawDashedRectangle(
  layer: Graphics,
  left: number,
  top: number,
  width: number,
  height: number,
  color: string,
): void {
  const dash = 6;
  const gap = 4;
  const sides: readonly (readonly [number, number, number, number])[] = [
    [left, top, left + width, top],
    [left + width, top, left + width, top + height],
    [left + width, top + height, left, top + height],
    [left, top + height, left, top],
  ];
  for (const [x1, y1, x2, y2] of sides) {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const dx = (x2 - x1) / length;
    const dy = (y2 - y1) / length;
    for (let at = 0; at < length; at += dash + gap) {
      const end = Math.min(at + dash, length);
      layer.moveTo(x1 + dx * at, y1 + dy * at).lineTo(x1 + dx * end, y1 + dy * end);
    }
  }
  layer.stroke({ width: 1.5, color });
}

export default function PixiFlowCanvas(props: PixiFlowCanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const [system] = useState(() => new ParticleSystem());
  useEffect(() => {
    latest.current = props;
  });
  const topology = JSON.stringify([props.nodes, props.edges, props.positions]);

  useEffect(() => {
    const element = container.current;
    if (element === null) {
      return undefined;
    }
    const application = new Application();
    let disposed = false;
    let ready = false;

    void application
      .init({
        resizeTo: element,
        backgroundAlpha: 0,
        antialias: true,
        preference: "webgl",
      })
      .then(() => {
        if (disposed) {
          application.destroy(true, { children: true });
          return;
        }
        ready = true;
        element.appendChild(application.canvas);
        const color = getComputedStyle(element).color;
        const layer = new Graphics();
        const particles = new Graphics();
        const marks = new Graphics();
        application.stage.addChild(layer, particles, marks);
        let labels: Text[] = [];
        let placed = placeNodes(
          latest.current.nodes,
          latest.current.positions,
          application.screen.width,
          application.screen.height,
        );

        const drawStatic = () => {
          const { nodes, edges, positions } = latest.current;
          placed = placeNodes(
            nodes,
            positions,
            application.screen.width,
            application.screen.height,
          );
          layer.clear();
          for (const edge of edges) {
            const from = placed.find((node) => node.id === edge.from);
            const to = placed.find((node) => node.id === edge.to);
            if (from !== undefined && to !== undefined) {
              layer
                .moveTo(from.x, from.y)
                .lineTo(to.x, to.y)
                .stroke({ width: 1, color, alpha: 0.35 });
            }
          }
          for (const node of placed) {
            const left = node.x - NODE_WIDTH / 2;
            const top = node.y - NODE_HEIGHT / 2;
            layer.roundRect(left, top, NODE_WIDTH, NODE_HEIGHT, 6).fill({
              color,
              alpha: node.addedLive === undefined ? 0.06 : 0.14,
            });
            if (node.addedLive === undefined) {
              layer.roundRect(left, top, NODE_WIDTH, NODE_HEIGHT, 6).stroke({ width: 1.5, color });
            } else {
              // A dashed outline: what was added during the run is not part of the project.
              drawDashedRectangle(layer, left, top, NODE_WIDTH, NODE_HEIGHT, color);
            }
          }
          for (const label of labels) {
            label.destroy();
          }
          labels = placed.map((node) => {
            const label = new Text({
              text: node.addedLive === undefined ? node.name : `✚ ${node.name}`,
              style: {
                fontSize: 12,
                fill: color,
                wordWrap: true,
                wordWrapWidth: NODE_WIDTH - 8,
                align: "center",
              },
            });
            label.anchor.set(0.5);
            label.position.set(node.x, node.y);
            return label;
          });
          application.stage.addChild(...labels);
        };
        drawStatic();
        application.renderer.on("resize", drawStatic);

        let sinceStats = 0;
        application.ticker.add((ticker) => {
          const { flows, speed, frozen, edges, onStats } = latest.current;
          const system_ = system;
          system_.setFlow(flows, speed);
          if (!frozen) {
            system_.advance(ticker.deltaMS);
          }
          particles.clear();
          for (const particle of system_.particles()) {
            const edge = edges.find((entry) => entry.id === particle.edgeId);
            const from = placed.find((node) => node.id === edge?.from);
            const to = placed.find((node) => node.id === edge?.to);
            if (from !== undefined && to !== undefined) {
              particles
                .circle(
                  from.x + (to.x - from.x) * particle.progress,
                  from.y + (to.y - from.y) * particle.progress,
                  3,
                )
                .fill({ color, alpha: 0.9 });
            }
          }
          marks.clear();
          for (const node of placed) {
            if (latest.current.downNodeIds.includes(node.id)) {
              const halfWidth = NODE_WIDTH / 2;
              const halfHeight = NODE_HEIGHT / 2;
              marks
                .moveTo(node.x - halfWidth, node.y - halfHeight)
                .lineTo(node.x + halfWidth, node.y + halfHeight)
                .moveTo(node.x + halfWidth, node.y - halfHeight)
                .lineTo(node.x - halfWidth, node.y + halfHeight)
                .stroke({ width: 2, color });
            }
          }
          sinceStats += ticker.deltaMS;
          if (sinceStats >= STATS_INTERVAL_MS) {
            sinceStats = 0;
            onStats({
              particles: system_.count,
              requestsPerParticle: system_.requestsPerParticle,
            });
          }
        });
      })
      .catch(() => {
        if (!disposed) {
          latest.current.onUnavailable();
        }
      });

    return () => {
      disposed = true;
      system.clear();
      if (ready) {
        application.destroy(true, { children: true });
      }
    };
    // The graph is redrawn from `latest` when its shape changes (see `topology`).
  }, [topology, system]);

  return (
    <div
      ref={container}
      role="img"
      aria-label={props.ariaLabel}
      aria-describedby={props.describedBy}
      className="h-64 w-full overflow-hidden rounded border border-border text-content"
    />
  );
}
