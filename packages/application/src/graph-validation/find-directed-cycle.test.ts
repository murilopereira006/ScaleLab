import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { findDirectedCycle } from "./find-directed-cycle";

describe("findDirectedCycle", () => {
  it("returns undefined for an empty graph", () => {
    expect(findDirectedCycle([])).toBeUndefined();
  });

  it("returns undefined for a chain and for a diamond", () => {
    expect(
      findDirectedCycle([
        ["a", "b"],
        ["b", "c"],
      ]),
    ).toBeUndefined();
    expect(
      findDirectedCycle([
        ["a", "b"],
        ["a", "c"],
        ["b", "d"],
        ["c", "d"],
      ]),
    ).toBeUndefined();
  });

  it("detects a self loop", () => {
    expect(findDirectedCycle([["a", "a"]])).toEqual(["a", "a"]);
  });

  it("detects a cycle and reports its nodes", () => {
    const cycle = findDirectedCycle([
      ["entry", "a"],
      ["a", "b"],
      ["b", "c"],
      ["c", "a"],
    ]);

    expect(cycle).toEqual(["a", "b", "c", "a"]);
  });

  it("never reports a cycle when every edge points to a higher index", () => {
    const forwardEdges = fc.array(
      fc.tuple(fc.integer({ min: 0, max: 20 }), fc.integer({ min: 1, max: 20 })),
      { maxLength: 40 },
    );

    fc.assert(
      fc.property(forwardEdges, (pairs) => {
        const connections = pairs.map(
          ([from, offset]) => [`n${from}`, `n${from + offset}`] as const,
        );

        expect(findDirectedCycle(connections)).toBeUndefined();
      }),
    );
  });
});
