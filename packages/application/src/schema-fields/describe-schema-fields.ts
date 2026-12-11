import { z } from "zod";

export type SchemaFieldKind = "integer" | "number" | "enum" | "boolean" | "number-list";

/** A form field derived from one property of a Zod object schema. */
export interface SchemaField {
  readonly key: string;
  readonly label: string;
  /** Unit shown next to the input, taken from the property name suffix (for example `Ms`). */
  readonly unit: string | null;
  readonly kind: SchemaFieldKind;
  /** The value may be `null`. In the form that is an empty input. */
  readonly isNullable: boolean;
  readonly options: readonly string[];
  readonly minimum: number | null;
  readonly isMinimumExclusive: boolean;
  readonly maximum: number | null;
}

const UNIT_SUFFIXES: readonly (readonly [suffix: string, unit: string])[] = [
  ["RequestsPerSecond", "requests/s"],
  ["BitsPerSecond", "bit/s"],
  ["Bytes", "bytes"],
  ["Ms", "ms"],
  ["Iops", "IOPS"],
  ["Cores", "cores"],
];

const ACRONYMS: ReadonlySet<string> = new Set(["cpu", "ttl", "sql", "ram", "iops"]);

function splitCamelCase(key: string): string[] {
  return key.split(/(?=[A-Z])/).map((word) => word.toLowerCase());
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `memoryBytes` becomes label "Memory" with unit "bytes"; `ttlMs` becomes "TTL" and "ms". */
export function describeKey(key: string): { readonly label: string; readonly unit: string | null } {
  const match = UNIT_SUFFIXES.find(
    ([suffix]) => key.endsWith(suffix) && key.length > suffix.length,
  );
  const [unitSuffix, unit] = match ?? [null, null];
  const baseKey = unitSuffix === null ? key : key.slice(0, key.length - unitSuffix.length);
  const words = splitCamelCase(baseKey).map((word) =>
    ACRONYMS.has(word) ? word.toUpperCase() : word,
  );
  const [first, ...rest] = words;
  const label = [first === undefined ? "" : capitalize(first), ...rest].join(" ");
  return { label, unit };
}

type JsonObject = Readonly<Record<string, unknown>>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function describeProperty(
  key: string,
  property: JsonObject,
  isRequired: boolean,
): SchemaField | null {
  let schema = property;
  let isNullable = !isRequired;
  const variants = property["anyOf"];
  if (Array.isArray(variants)) {
    const objectVariants = variants.filter(isJsonObject);
    const nonNull = objectVariants.filter((variant) => variant["type"] !== "null");
    if (nonNull.length !== 1 || nonNull.length === objectVariants.length) {
      return null;
    }
    isNullable = true;
    schema = nonNull[0] ?? property;
  }

  const { label, unit } = describeKey(key);
  if (property["type"] === "array" && isJsonObject(property["items"])) {
    // A list of numbers is edited as text separated by commas; an empty list is a valid value.
    const items = property["items"];
    if (items["type"] !== "number" && items["type"] !== "integer") {
      return null;
    }
    const exclusiveMinimum = readNumber(items["exclusiveMinimum"]);
    return {
      key,
      label,
      unit,
      isNullable: false,
      kind: "number-list",
      options: [],
      minimum: exclusiveMinimum ?? readNumber(items["minimum"]),
      isMinimumExclusive: exclusiveMinimum !== null,
      maximum: readNumber(items["maximum"]),
    };
  }
  const common = { key, label, unit, isNullable };
  const enumValues = schema["enum"];
  if (Array.isArray(enumValues)) {
    return {
      ...common,
      kind: "enum",
      options: enumValues.filter((option): option is string => typeof option === "string"),
      minimum: null,
      isMinimumExclusive: false,
      maximum: null,
    };
  }
  const type = schema["type"];
  if (type === "boolean") {
    return {
      ...common,
      kind: "boolean",
      options: [],
      minimum: null,
      isMinimumExclusive: false,
      maximum: null,
    };
  }
  if (type === "integer" || type === "number") {
    const exclusiveMinimum = readNumber(schema["exclusiveMinimum"]);
    return {
      ...common,
      kind: type,
      options: [],
      minimum: exclusiveMinimum ?? readNumber(schema["minimum"]),
      isMinimumExclusive: exclusiveMinimum !== null,
      maximum: readNumber(schema["maximum"]),
    };
  }
  return null;
}

/**
 * Derives form fields from the properties of an object schema, so a component's settings
 * form is generated from the same schema that validates them. Unsupported property types
 * (nested objects, lists of anything but numbers) are skipped: they need a dedicated editor.
 */
export function describeSchemaFields(schema: z.ZodType): readonly SchemaField[] {
  const jsonSchema: unknown = z.toJSONSchema(schema, { io: "input" });
  if (!isJsonObject(jsonSchema) || !isJsonObject(jsonSchema["properties"])) {
    return [];
  }
  const required = new Set<unknown>(
    Array.isArray(jsonSchema["required"]) ? jsonSchema["required"] : [],
  );

  return Object.entries(jsonSchema["properties"]).flatMap(([key, property]) => {
    const field = isJsonObject(property)
      ? describeProperty(key, property, required.has(key))
      : null;
    return field === null ? [] : [field];
  });
}
