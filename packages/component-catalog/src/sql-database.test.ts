import { describe, expect, it } from "vitest";
import { sqlDatabaseConfigSchema, sqlDatabaseDefinition } from "./sql-database";

describe("sqlDatabaseDefinition", () => {
  it("accepts its default configuration", () => {
    expect(sqlDatabaseConfigSchema.safeParse(sqlDatabaseDefinition.defaultConfig).success).toBe(
      true,
    );
  });

  it.each([{ maxConnections: 0 }, { maxConnections: 2.5 }, { diskIops: 0 }, { cpuCores: -1 }])(
    "rejects %j",
    (invalidOverride) => {
      const result = sqlDatabaseConfigSchema.safeParse({
        ...sqlDatabaseDefinition.defaultConfig,
        ...invalidOverride,
      });

      expect(result.success).toBe(false);
    },
  );

  it("does not carry a read ratio: reads and writes belong to request classes", () => {
    const parsed = sqlDatabaseConfigSchema.parse({
      ...sqlDatabaseDefinition.defaultConfig,
      readRatio: 0.9,
    });

    expect("readRatio" in parsed).toBe(false);
  });

  it("only accepts SQL queries", () => {
    expect(sqlDatabaseDefinition.ports.map((port) => [port.direction, port.kind])).toEqual([
      ["input", "sql"],
    ]);
  });
});
