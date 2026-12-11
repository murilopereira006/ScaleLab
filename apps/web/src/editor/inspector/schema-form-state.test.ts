import type { SchemaField } from "@scalelab/application";
import { describe, expect, it } from "vitest";
import { formatFieldValue, parseFieldText, pickFieldErrors } from "./schema-form-state";

const baseField: SchemaField = {
  key: "ttlMs",
  label: "TTL",
  unit: "ms",
  kind: "number",
  isNullable: false,
  options: [],
  minimum: 0,
  isMinimumExclusive: true,
  maximum: null,
};

describe("formatFieldValue", () => {
  it("shows null as an empty input", () => {
    expect(formatFieldValue(null)).toBe("");
    expect(formatFieldValue(undefined)).toBe("");
  });

  it("shows numbers and strings as typed", () => {
    expect(formatFieldValue(1500)).toBe("1500");
    expect(formatFieldValue("weighted")).toBe("weighted");
  });
});

describe("parseFieldText", () => {
  it("parses numbers", () => {
    expect(parseFieldText(baseField, "2.5")).toEqual({ isValid: true, value: 2.5 });
  });

  it("rejects text that is not a number", () => {
    expect(parseFieldText(baseField, "abc")).toMatchObject({ isValid: false });
  });

  it("rejects an empty required field", () => {
    expect(parseFieldText(baseField, "  ")).toMatchObject({ isValid: false });
  });

  it("turns an empty nullable field into null", () => {
    expect(parseFieldText({ ...baseField, isNullable: true }, "")).toEqual({
      isValid: true,
      value: null,
    });
  });

  it("passes enum and boolean values through", () => {
    expect(parseFieldText({ ...baseField, kind: "enum" }, "weighted")).toEqual({
      isValid: true,
      value: "weighted",
    });
    expect(parseFieldText({ ...baseField, kind: "boolean" }, "true")).toEqual({
      isValid: true,
      value: true,
    });
  });
});

describe("number lists", () => {
  const listField: SchemaField = { ...baseField, key: "weights", kind: "number-list", unit: null };

  it("shows a list separated by commas and an empty list as nothing", () => {
    expect(formatFieldValue([3, 2.5, 1])).toBe("3, 2.5, 1");
    expect(formatFieldValue([])).toBe("");
  });

  it("parses text separated by commas, ignoring blanks", () => {
    expect(parseFieldText(listField, "3, 2.5 ,1")).toEqual({ isValid: true, value: [3, 2.5, 1] });
    expect(parseFieldText(listField, " ")).toEqual({ isValid: true, value: [] });
    expect(parseFieldText(listField, "1,,2")).toEqual({ isValid: true, value: [1, 2] });
  });

  it("rejects an item that is not a number", () => {
    expect(parseFieldText(listField, "1, abc")).toEqual({ isValid: false, error: "not-a-number" });
  });

  it("gives back the same list it showed", () => {
    const value = [4, 1.5, 2];

    expect(parseFieldText(listField, formatFieldValue(value))).toEqual({ isValid: true, value });
  });
});

describe("pickFieldErrors", () => {
  it("keeps the first message for each top level key", () => {
    expect(
      pickFieldErrors([
        { path: ["replicas"], message: "Too small" },
        { path: ["replicas"], message: "Not an integer" },
        { path: ["strategy"], message: "Invalid option" },
        { path: [], message: "ignored" },
      ]),
    ).toEqual({ replicas: "Too small", strategy: "Invalid option" });
  });
});
