import { describe, expect, it } from "vitest";
import { isAtLimit } from "./at-limit";

const keepingUp = {
  utilization: 0.5,
  status: "ok",
  queued: 0,
  rejected: 0,
  step: 1,
  isDown: false,
} as const;

describe("a component at its limit", () => {
  it("is one that is saturated", () => {
    expect(isAtLimit({ ...keepingUp, utilization: 1.1, status: "saturated" })).toBe(true);
  });

  it("is one that turns requests away, even below saturation", () => {
    expect(isAtLimit({ ...keepingUp, rejected: 3 })).toBe(true);
  });

  it("is not one that keeps up, one that is down, nor one outside a run", () => {
    expect(isAtLimit(keepingUp)).toBe(false);
    expect(isAtLimit({ ...keepingUp, status: "saturated", isDown: true })).toBe(false);
    expect(isAtLimit(undefined)).toBe(false);
  });
});
