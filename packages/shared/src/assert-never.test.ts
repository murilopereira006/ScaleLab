import { describe, expect, it } from "vitest";
import { assertNever } from "./assert-never";

describe("assertNever", () => {
  it("throws an error describing the unexpected value", () => {
    const unexpectedValue = "unknown-kind" as never;

    expect(() => assertNever(unexpectedValue)).toThrow('Unexpected value: "unknown-kind"');
  });
});
