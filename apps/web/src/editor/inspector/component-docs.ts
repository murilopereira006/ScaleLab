import type { MessageKey } from "../../i18n/message-types";

/** Types of components that have documentation in the inspector. */
export const DOCUMENTED_COMPONENT_TYPES = [
  "traffic-generator",
  "physical-server",
  "load-balancer",
  "application-server",
  "cache",
  "sql-database",
  "message-queue",
  "worker",
] as const;
export type DocumentedComponentType = (typeof DOCUMENTED_COMPONENT_TYPES)[number];

export function isDocumentedComponentType(type: string): type is DocumentedComponentType {
  return DOCUMENTED_COMPONENT_TYPES.some((documented) => documented === type);
}

export interface ComponentDocKeys {
  readonly how: MessageKey;
  readonly formulas: MessageKey;
  readonly limits: MessageKey;
}

export function docKeysOf(type: DocumentedComponentType): ComponentDocKeys {
  return {
    how: `docs.${type}.how`,
    formulas: `docs.${type}.formulas`,
    limits: `docs.${type}.limits`,
  };
}

/** One figure that follows from the settings of the node, with the values its sentence needs. */
export interface ComponentFact {
  /** A message key, looked up when it is shown. */
  readonly key: string;
  readonly values: Readonly<Record<string, number>>;
}

const BYTES_PER_GIB = 1024 ** 3;

function numberOf(config: Readonly<Record<string, unknown>>, key: string): number | null {
  const value = config[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * What the settings of a component add up to, in the terms of the model: the capacity a server
 * has, how much of the keys a cache holds, how many connections a database shares. They are
 * derived from the settings alone, so they say nothing about the load.
 */
export function factsOf(type: string, config: Readonly<Record<string, unknown>>): ComponentFact[] {
  const facts: ComponentFact[] = [];
  switch (type) {
    case "application-server":
    case "worker": {
      const replicas = numberOf(config, "replicas");
      const cores = numberOf(config, "coresPerReplica");
      if (replicas !== null && cores !== null) {
        facts.push({
          key: "docs.fact.cores",
          values: { replicas, cores, total: replicas * cores },
        });
      }
      break;
    }
    case "cache": {
      const memory = numberOf(config, "memoryBytes");
      const item = numberOf(config, "itemSizeBytes");
      const keys = numberOf(config, "keyspaceSize");
      if (memory !== null && item !== null && item > 0) {
        const items = Math.floor(memory / item);
        facts.push({ key: "docs.fact.cacheItems", values: { items } });
        if (keys !== null && keys > 0) {
          facts.push({
            key: "docs.fact.cacheShare",
            values: { share: Math.min(1, items / keys) },
          });
        }
      }
      break;
    }
    case "sql-database": {
      const connections = numberOf(config, "maxConnections");
      const cores = numberOf(config, "cpuCores");
      if (connections !== null && cores !== null && cores > 0) {
        facts.push({
          key: "docs.fact.connectionsPerCore",
          values: { connections, cores, perCore: connections / cores },
        });
      }
      break;
    }
    case "physical-server": {
      const cores = numberOf(config, "cpuCores");
      const memory = numberOf(config, "memoryBytes");
      if (cores !== null && memory !== null) {
        facts.push({
          key: "docs.fact.machine",
          values: { cores, memoryGib: memory / BYTES_PER_GIB },
        });
      }
      break;
    }
    default:
      break;
  }
  return facts;
}
