import { ValidationError } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { checkUntrustedJson } from "./untrusted-json";

const limits = { maxDepth: 5, maxValues: 20, maxStringLength: 10 };
const codeOf = (action: () => void): string | undefined => {
  try {
    action();
  } catch (error) {
    return error instanceof ValidationError ? error.issues[0]?.code : "OTHER";
  }
  return undefined;
};

describe("the shape of untrusted JSON", () => {
  it("accepts a document inside every limit", () => {
    expect(
      codeOf(() => {
        checkUntrustedJson({ a: [1, "x", { b: null }] }, limits);
      }),
    ).toBeUndefined();
  });

  it("refuses a document nested too deeply, without overflowing the stack", () => {
    let deep: unknown = 1;
    for (let level = 0; level < 100_000; level += 1) {
      deep = [deep];
    }
    expect(
      codeOf(() => {
        checkUntrustedJson(deep);
      }),
    ).toBe("DEPTH_EXCEEDED");
  });

  it("refuses too many values and texts that are too long", () => {
    expect(
      codeOf(() => {
        checkUntrustedJson(
          Array.from({ length: 30 }, () => 0),
          limits,
        );
      }),
    ).toBe("TOO_COMPLEX");
    expect(
      codeOf(() => {
        checkUntrustedJson({ name: "x".repeat(11) }, limits);
      }),
    ).toBe("STRING_TOO_LONG");
  });

  it("refuses numbers that are not finite", () => {
    expect(
      codeOf(() => {
        checkUntrustedJson(JSON.parse('{"n": 1e999}'));
      }),
    ).toBe("NON_FINITE_NUMBER");
  });

  it("refuses the keys that name a prototype, wherever they are", () => {
    for (const text of [
      '{"__proto__": {"x": 1}}',
      '{"a": [{"constructor": 1}]}',
      '{"prototype": 1}',
    ]) {
      expect(
        codeOf(() => {
          checkUntrustedJson(JSON.parse(text));
        }),
      ).toBe("FORBIDDEN_KEY");
    }
  });
});
