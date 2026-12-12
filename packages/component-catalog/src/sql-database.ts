import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const SQL_DATABASE_TYPE_ID = componentTypeIdSchema.parse("sql-database");

const BYTES_PER_GIBIBYTE = 1024 ** 3;

/**
 * Capacity of a SQL database. What each query costs (CPU, IOPS, connection hold time and the
 * read/write nature) is declared by the request class step that issues it, so the same
 * database can serve classes with very different access patterns.
 */
export const sqlDatabaseConfigSchema = z.object({
  /** Size of the connection pool. Requests wait for a free connection when it is exhausted. */
  maxConnections: z.number().int().positive(),
  cpuCores: z.number().positive(),
  diskIops: z.number().positive(),
  storageBytes: z.number().positive(),
});
export type SqlDatabaseConfig = z.infer<typeof sqlDatabaseConfigSchema>;

export const sqlDatabaseDefinition = defineNodeDefinition<SqlDatabaseConfig>({
  type: SQL_DATABASE_TYPE_ID,
  displayName: "SQL database",
  description: "Relational database with a bounded connection pool, CPU and disk IOPS.",
  category: "storage",
  ports: [{ id: portIdSchema.parse("queries"), name: "Queries", direction: "input", kind: "sql" }],
  configSchema: sqlDatabaseConfigSchema,
  defaultConfig: {
    maxConnections: 100,
    cpuCores: 4,
    diskIops: 3000,
    storageBytes: 100 * BYTES_PER_GIBIBYTE,
  },
  isSimulatable: true,
  simulationModel: {
    analytical: ["database", "queueing"],
    discreteEvent: ["database"],
    documentation: "analytical-engine.md",
  },
  costModel: {
    models: ["compute", "storage"],
    note: "Cores and memory of the instance, and the disk and IOPS kept for it.",
  },
});
