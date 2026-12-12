import { useI18n } from "../../i18n";
import type { MessageKey } from "../../i18n/message-types";
import { BOX_HEIGHT, BOX_WIDTH, layoutContext } from "./c4-layout";
import type { C4ContextModel, C4Element } from "./c4-model";

interface ContextViewProps {
  readonly model: C4ContextModel;
}

const KIND_LABEL: Readonly<Record<C4Element["kind"], MessageKey>> = {
  person: "c4.kind.person",
  system: "c4.kind.system",
  unassigned: "c4.kind.unassigned",
};

/** The point where the line from one box center to another leaves the first box. */
function edgePoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { x: number; y: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const scale = Math.min(
    dx === 0 ? Infinity : BOX_WIDTH / 2 / Math.abs(dx),
    dy === 0 ? Infinity : BOX_HEIGHT / 2 / Math.abs(dy),
  );
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}

/**
 * The context level of C4: people and systems, and what each depends on. Every element and
 * relationship is also written out in the list below the drawing, so the view does not rely on
 * seeing it.
 */
export function ContextView({ model }: ContextViewProps) {
  const { t } = useI18n();
  const layout = layoutContext(model);
  const nameOf = (element: C4Element) =>
    element.kind === "unassigned" ? t("c4.unassignedName") : element.name;
  const byId = new Map(model.elements.map((element) => [element.id, element]));
  const placed = new Map(layout.boxes.map((box) => [box.id, box]));
  const centerOf = (id: string) => {
    const box = placed.get(id);
    return box === undefined
      ? { x: 0, y: 0 }
      : { x: box.x + BOX_WIDTH / 2, y: box.y + BOX_HEIGHT / 2 };
  };

  if (model.elements.length === 0) {
    return <p className="text-content-muted">{t("c4.empty")}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-auto rounded border border-border bg-surface">
        <svg
          role="img"
          aria-label={t("c4.context.label")}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${String(layout.width)} ${String(layout.height)}`}
          className="text-content"
        >
          <defs>
            <marker
              id="c4-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          {model.relationships.map((relationship) => {
            const from = centerOf(relationship.sourceId);
            const to = centerOf(relationship.targetId);
            const start = edgePoint(from, to);
            const end = edgePoint(to, from);
            return (
              <g key={`${relationship.sourceId}>${relationship.targetId}`}>
                <line
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke="currentColor"
                  strokeWidth={1.5}
                  markerEnd="url(#c4-arrow)"
                />
                <text
                  x={(start.x + end.x) / 2}
                  y={(start.y + end.y) / 2 - 4}
                  textAnchor="middle"
                  fontSize={11}
                  fill="currentColor"
                >
                  {relationship.connectionCount}
                </text>
              </g>
            );
          })}
          {layout.boxes.map((box) => {
            const element = byId.get(box.id);
            if (element === undefined) {
              return null;
            }
            return (
              <g key={box.id} data-element={element.kind}>
                <rect
                  x={box.x}
                  y={box.y}
                  width={BOX_WIDTH}
                  height={BOX_HEIGHT}
                  rx={element.kind === "person" ? 40 : 6}
                  fill="var(--color-surface-raised, transparent)"
                  stroke="currentColor"
                  strokeWidth={element.kind === "system" ? 2 : 1.5}
                  strokeDasharray={element.kind === "unassigned" ? "6 4" : undefined}
                />
                <text
                  x={box.x + BOX_WIDTH / 2}
                  y={box.y + 30}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={600}
                  fill="currentColor"
                >
                  {nameOf(element)}
                </text>
                <text
                  x={box.x + BOX_WIDTH / 2}
                  y={box.y + 50}
                  textAnchor="middle"
                  fontSize={11}
                  fill="currentColor"
                >
                  {t(KIND_LABEL[element.kind])}
                </text>
                {element.kind === "person" ? null : (
                  <text
                    x={box.x + BOX_WIDTH / 2}
                    y={box.y + 68}
                    textAnchor="middle"
                    fontSize={11}
                    fill="currentColor"
                  >
                    {t("c4.components", { count: element.componentCount })}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <section aria-labelledby="c4-relationships">
        <h3 id="c4-relationships" className="font-semibold">
          {t("c4.relationships")}
        </h3>
        {model.relationships.length === 0 ? (
          <p className="text-content-muted">{t("c4.noRelationships")}</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {model.relationships.map((relationship) => {
              const source = byId.get(relationship.sourceId);
              const target = byId.get(relationship.targetId);
              return (
                <li key={`${relationship.sourceId}>${relationship.targetId}`}>
                  {t("c4.relationship", {
                    source: source === undefined ? relationship.sourceId : nameOf(source),
                    target: target === undefined ? relationship.targetId : nameOf(target),
                    count: relationship.connectionCount,
                  })}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
