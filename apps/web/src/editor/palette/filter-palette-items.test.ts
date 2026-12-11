import { describe, expect, it } from "vitest";
import { filterPaletteItems } from "./filter-palette-items";
import type { PaletteItem } from "./palette.types";

const items: readonly PaletteItem[] = [
  {
    type: "cache",
    displayName: "Cache",
    description: "In-memory store",
    category: "storage",
    isSimulatable: false,
    engines: [],
  },
  {
    type: "sql-database",
    displayName: "SQL database",
    description: "Relational data",
    category: "storage",
    isSimulatable: false,
    engines: [],
  },
  {
    type: "worker",
    displayName: "Worker",
    description: "Runs jobs from a queue",
    category: "compute",
    isSimulatable: false,
    engines: [],
  },
];

const typesOf = (result: readonly PaletteItem[]) => result.map((item) => item.type);

describe("filterPaletteItems", () => {
  it("returns everything without a query or category", () => {
    expect(typesOf(filterPaletteItems(items, "", null))).toEqual([
      "cache",
      "sql-database",
      "worker",
    ]);
  });

  it("matches the name case-insensitively and ignores surrounding spaces", () => {
    expect(typesOf(filterPaletteItems(items, "  SQL ", null))).toEqual(["sql-database"]);
  });

  it("matches the description", () => {
    expect(typesOf(filterPaletteItems(items, "queue", null))).toEqual(["worker"]);
  });

  it("combines the query with the category", () => {
    expect(typesOf(filterPaletteItems(items, "data", "storage"))).toEqual(["sql-database"]);
    expect(typesOf(filterPaletteItems(items, "worker", "storage"))).toEqual([]);
  });

  it("filters by category alone", () => {
    expect(typesOf(filterPaletteItems(items, "", "compute"))).toEqual(["worker"]);
  });
});
