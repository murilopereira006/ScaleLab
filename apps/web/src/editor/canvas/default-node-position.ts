const FIRST_POSITION_OFFSET = 80;
const STEP = 48;
const POSITIONS_PER_CASCADE = 8;

/** Cascading position for components added without a drop point, so they never fully overlap. */
export function calculateDefaultNodePosition(existingNodeCount: number): { x: number; y: number } {
  const offset = FIRST_POSITION_OFFSET + (existingNodeCount % POSITIONS_PER_CASCADE) * STEP;
  return { x: offset, y: offset };
}
