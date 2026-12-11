import { describe, expect, it } from "vitest";
import {
  HOST_MIN_SIZE,
  calculateCenter,
  calculateHostSize,
  findHostAtPoint,
  toAbsolutePosition,
  toRelativePosition,
} from "./host-nesting";

const host = (hostId: string, x: number, y: number) => ({ hostId, x, y, width: 100, height: 100 });

describe("findHostAtPoint", () => {
  it("returns the host that contains the point", () => {
    expect(findHostAtPoint({ x: 150, y: 50 }, [host("a", 0, 0), host("b", 120, 0)])).toBe("b");
  });

  it("returns null outside every host", () => {
    expect(findHostAtPoint({ x: 500, y: 500 }, [host("a", 0, 0)])).toBeNull();
  });

  it("prefers the host drawn last when they overlap", () => {
    expect(findHostAtPoint({ x: 50, y: 50 }, [host("under", 0, 0), host("over", 40, 40)])).toBe(
      "over",
    );
  });

  it("treats the border as inside", () => {
    expect(findHostAtPoint({ x: 100, y: 100 }, [host("a", 0, 0)])).toBe("a");
  });
});

describe("calculateHostSize", () => {
  it("never goes below the minimum", () => {
    expect(calculateHostSize([])).toEqual(HOST_MIN_SIZE);
    expect(calculateHostSize([{ x: 10, y: 10 }])).toEqual(HOST_MIN_SIZE);
  });

  it("grows to contain far away nested nodes", () => {
    const size = calculateHostSize([{ x: 800, y: 600 }]);

    expect(size.width).toBeGreaterThan(800);
    expect(size.height).toBeGreaterThan(600);
  });
});

describe("position conversion", () => {
  it("round-trips between absolute and relative positions", () => {
    const hostPosition = { x: 100, y: 40 };
    const absolute = { x: 130, y: 90 };

    expect(toAbsolutePosition(toRelativePosition(absolute, hostPosition), hostPosition)).toEqual(
      absolute,
    );
  });

  it("finds the center of a box", () => {
    expect(calculateCenter({ x: 10, y: 20 }, { width: 100, height: 40 })).toEqual({ x: 60, y: 40 });
  });
});
