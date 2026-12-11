import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { clamp } from "./clamp";

const finiteNumber = fc.double({ noNaN: true, noDefaultInfinity: true });
const orderedRange = fc.tuple(finiteNumber, finiteNumber).map(([first, second]) => ({
  minimum: Math.min(first, second),
  maximum: Math.max(first, second),
}));

describe("clamp", () => {
  it("returns the value unchanged when it is inside the range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it("returns the nearest bound when the value is outside the range", () => {
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(42, 0, 10)).toBe(10);
  });

  it("rejects an inverted range", () => {
    expect(() => clamp(1, 10, 0)).toThrow(RangeError);
  });

  it("rejects NaN arguments", () => {
    expect(() => clamp(Number.NaN, 0, 1)).toThrow(RangeError);
  });

  it("always returns a value within the range", () => {
    fc.assert(
      fc.property(finiteNumber, orderedRange, (value, { minimum, maximum }) => {
        const result = clamp(value, minimum, maximum);

        expect(result).toBeGreaterThanOrEqual(minimum);
        expect(result).toBeLessThanOrEqual(maximum);
      }),
    );
  });

  it("is idempotent", () => {
    fc.assert(
      fc.property(finiteNumber, orderedRange, (value, { minimum, maximum }) => {
        const once = clamp(value, minimum, maximum);

        expect(clamp(once, minimum, maximum)).toBe(once);
      }),
    );
  });

  it("leaves values already inside the range untouched", () => {
    fc.assert(
      fc.property(
        // Ranges are kept small enough that `maximum - minimum` cannot overflow to Infinity,
        // which would make the test's own interpolation produce NaN.
        orderedRange.filter(({ minimum, maximum }) => Number.isFinite(maximum - minimum)),
        fc.double({ min: 0, max: 1, noNaN: true }),
        ({ minimum, maximum }, ratio) => {
          const inside = minimum + (maximum - minimum) * ratio;
          const boundedInside = Math.min(Math.max(inside, minimum), maximum);

          expect(clamp(boundedInside, minimum, maximum)).toBe(boundedInside);
        },
      ),
    );
  });
});
