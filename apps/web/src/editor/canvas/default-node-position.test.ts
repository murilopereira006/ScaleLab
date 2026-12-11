import { describe, expect, it } from "vitest";
import { calculateDefaultNodePosition } from "./default-node-position";

describe("calculateDefaultNodePosition", () => {
  it("cascades new nodes diagonally", () => {
    expect(calculateDefaultNodePosition(0)).toEqual({ x: 80, y: 80 });
    expect(calculateDefaultNodePosition(1)).toEqual({ x: 128, y: 128 });
  });

  it("wraps around so positions stay on screen", () => {
    expect(calculateDefaultNodePosition(8)).toEqual(calculateDefaultNodePosition(0));
  });
});
