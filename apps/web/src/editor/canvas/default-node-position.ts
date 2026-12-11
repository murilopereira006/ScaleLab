const FIRST_POSITION_OFFSET = 80;
const COLUMN_SPACING = 280;
const ROW_SPACING = 240;
const COLUMNS = 3;
const ROWS = 3;

/**
 * Grid position for components added without a drop point, sized so that nodes do not overlap.
 * It wraps after one screenful, which only repeats positions for very large diagrams.
 */
export function calculateDefaultNodePosition(existingNodeCount: number): { x: number; y: number } {
  const slot = existingNodeCount % (COLUMNS * ROWS);
  return {
    x: FIRST_POSITION_OFFSET + (slot % COLUMNS) * COLUMN_SPACING,
    y: FIRST_POSITION_OFFSET + Math.floor(slot / COLUMNS) * ROW_SPACING,
  };
}
