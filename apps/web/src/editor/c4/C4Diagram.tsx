import { BOX_HEIGHT, BOX_WIDTH, type C4Layout, type PlacedBoundary } from "./c4-layout";

export interface DiagramBox {
  readonly id: string;
  readonly title: string;
  /** The C4 type of the element, in brackets: it says what a shape says, in words. */
  readonly kind: string;
  readonly detail?: string;
  readonly shape: "person" | "system" | "container";
  readonly isDashed?: boolean;
  /** Label of the action that opens the element, when it can be opened. */
  readonly openLabel?: string;
}

export interface DiagramBoundary {
  readonly id: string;
  readonly title: string;
  readonly isDashed: boolean;
}

export interface DiagramRelationship {
  readonly sourceId: string;
  readonly targetId: string;
  readonly label: string;
}

interface C4DiagramProps {
  readonly label: string;
  readonly layout: C4Layout & { readonly boundaries?: readonly PlacedBoundary[] };
  readonly boxes: readonly DiagramBox[];
  readonly boundaries?: readonly DiagramBoundary[];
  readonly relationships: readonly DiagramRelationship[];
  readonly onOpen?: (id: string) => void;
}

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
 * Draws a C4 view as an SVG with the text color of the page, so it follows the theme. Meaning is
 * carried by the shape, the dashes and the bracketed type written in each box, never by color.
 */
export function C4Diagram({
  label,
  layout,
  boxes,
  boundaries = [],
  relationships,
  onOpen,
}: C4DiagramProps) {
  const placed = new Map(layout.boxes.map((box) => [box.id, box]));
  const placedBoundaries = new Map((layout.boundaries ?? []).map((entry) => [entry.id, entry]));
  const centerOf = (id: string) => {
    const box = placed.get(id);
    return box === undefined
      ? { x: 0, y: 0 }
      : { x: box.x + BOX_WIDTH / 2, y: box.y + BOX_HEIGHT / 2 };
  };

  return (
    <div className="overflow-auto rounded border border-border bg-surface">
      <svg
        role="group"
        aria-label={label}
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
        {boundaries.map((boundary) => {
          const area = placedBoundaries.get(boundary.id);
          return area === undefined ? null : (
            <g key={boundary.id} data-boundary={boundary.id}>
              <rect
                x={area.x}
                y={area.y}
                width={area.width}
                height={area.height}
                rx={8}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeDasharray={boundary.isDashed ? "6 4" : undefined}
              />
              <text
                x={area.x + 14}
                y={area.y + 22}
                fontSize={13}
                fontWeight={600}
                fill="currentColor"
              >
                {boundary.title}
              </text>
            </g>
          );
        })}
        {relationships.map((relationship) => {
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
                {relationship.label}
              </text>
            </g>
          );
        })}
        {boxes.map((box) => {
          const position = placed.get(box.id);
          if (position === undefined) {
            return null;
          }
          const canOpen = onOpen !== undefined && box.openLabel !== undefined;
          return (
            <g
              key={box.id}
              data-element={box.shape}
              role={canOpen ? "button" : undefined}
              tabIndex={canOpen ? 0 : undefined}
              // The name of the button is what is written in the box; the action is its description.
              aria-description={canOpen ? box.openLabel : undefined}
              className={canOpen ? "cursor-pointer focus-visible:outline-2" : undefined}
              onClick={
                canOpen
                  ? () => {
                      onOpen(box.id);
                    }
                  : undefined
              }
              onKeyDown={
                canOpen
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onOpen(box.id);
                      }
                    }
                  : undefined
              }
            >
              <rect
                x={position.x}
                y={position.y}
                width={BOX_WIDTH}
                height={BOX_HEIGHT}
                rx={box.shape === "person" ? 40 : 6}
                fill="var(--color-surface-raised, transparent)"
                stroke="currentColor"
                strokeWidth={box.shape === "system" ? 2 : 1.5}
                strokeDasharray={box.isDashed === true ? "6 4" : undefined}
              />
              <text
                x={position.x + BOX_WIDTH / 2}
                y={position.y + 30}
                textAnchor="middle"
                fontSize={14}
                fontWeight={600}
                fill="currentColor"
              >
                {box.title}
              </text>
              <text
                x={position.x + BOX_WIDTH / 2}
                y={position.y + 50}
                textAnchor="middle"
                fontSize={11}
                fill="currentColor"
              >
                {box.kind}
              </text>
              {box.detail === undefined ? null : (
                <text
                  x={position.x + BOX_WIDTH / 2}
                  y={position.y + 68}
                  textAnchor="middle"
                  fontSize={11}
                  fill="currentColor"
                >
                  {box.detail}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
