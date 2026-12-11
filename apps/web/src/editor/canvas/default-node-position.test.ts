import { describe, expect, it } from "vitest";
import { calculateDefaultNodePosition } from "./default-node-position";

describe("calculateDefaultNodePosition", () => {
  it("fills a grid row by row", () => {
    expect(calculateDefaultNodePosition(0)).toEqual({ x: 80, y: 80 });
    expect(calculateDefaultNodePosition(1)).toEqual({ x: 360, y: 80 });
    expect(calculateDefaultNodePosition(3)).toEqual({ x: 80, y: 320 });
  });

  it("never places two of the first nine nodes at the same spot", () => {
    const positions = Array.from({ length: 9 }, (_, count) =>
      JSON.stringify(calculateDefaultNodePosition(count)),
    );

    expect(new Set(positions).size).toBe(9);
  });

  it("wraps around after one screenful", () => {
    expect(calculateDefaultNodePosition(9)).toEqual(calculateDefaultNodePosition(0));
  });
});
