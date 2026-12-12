import { nodeOf, type DiagnosisContext } from "./context";
import { DiagnosisRule, type Diagnosis, type Severity } from "./diagnosis";

/** Utilization from which a resource counts as high, and from which it cannot keep up. */
export const HIGH_UTILIZATION = 0.8;
export const SATURATED_UTILIZATION = 1;
/** Share of the queries that are reads from which a database is read-heavy. */
export const READ_HEAVY_SHARE = 0.6;
/** Mean wait for a connection, in milliseconds, from which the pool is a bottleneck. */
export const CONNECTION_WAIT_LIMIT_MS = 20;
/** Utilization of the target of retries, and share of its rejections, from which they pile on. */
export const OVERLOADED_TARGET = 0.9;
export const REJECTION_LIMIT = 0.05;
/** A component that costs this share of the total, or more, is worth a look when it is idle. */
export const COSTLY_SHARE = 0.2;
export const IDLE_UTILIZATION = 0.2;

/** The causes the rules can find, as the codes the interface has a text for. */
export const DIAGNOSIS_CAUSES = [
  "cpu-near-limit",
  "reads-overload-the-database",
  "connection-pool-exhausted",
  "workers-cannot-keep-up",
  "retries-amplify-overload",
  "failure-has-no-redundancy",
  "paying-for-idle-capacity",
] as const;

const severityOf = (utilization: number): Severity =>
  utilization >= SATURATED_UTILIZATION ? "critical" : "warning";

const resourceOf = (
  utilizations: readonly { resource: string; utilization: number }[],
  name: string,
) => utilizations.find((entry) => entry.resource === name)?.utilization ?? 0;

/** Application servers and workers whose cores are nearly all in use. */
export class HighCpuRule extends DiagnosisRule {
  constructor() {
    super("high-cpu");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    return context.nodes.flatMap((node): Diagnosis[] => {
      const cpu = resourceOf(node.resources, "cpu");
      if (
        (node.kind !== "application-server" && node.kind !== "worker") ||
        cpu < HIGH_UTILIZATION
      ) {
        return [];
      }
      return [
        {
          rule: this.id,
          cause: "cpu-near-limit",
          severity: severityOf(cpu),
          nodeId: node.id,
          evidence: [
            { metric: "cpu-utilization", value: cpu, unit: "ratio", nodeId: node.id },
            {
              metric: "arrival-rate",
              value: node.arrivalRatePerSecond,
              unit: "per-second",
              nodeId: node.id,
            },
            ...(node.replicas === null
              ? []
              : [
                  {
                    metric: "replicas",
                    value: node.replicas,
                    unit: "count" as const,
                    nodeId: node.id,
                  },
                ]),
          ],
        },
      ];
    });
  }
}

/** A database that is busy and mostly asked to read, with no cache in front of it. */
export class ReadHeavyDatabaseRule extends DiagnosisRule {
  constructor() {
    super("read-heavy-database");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    if (context.nodes.some((node) => node.kind === "cache")) {
      return [];
    }
    return context.databases.flatMap((database): Diagnosis[] => {
      const node = nodeOf(context, database.nodeId);
      if (node === undefined) {
        return [];
      }
      const busy = Math.max(
        resourceOf(node.resources, "cpu"),
        resourceOf(node.resources, "disk-iops"),
      );
      if (busy < HIGH_UTILIZATION || database.readShare < READ_HEAVY_SHARE) {
        return [];
      }
      return [
        {
          rule: this.id,
          cause: "reads-overload-the-database",
          severity: severityOf(busy),
          nodeId: node.id,
          evidence: [
            { metric: "database-utilization", value: busy, unit: "ratio", nodeId: node.id },
            { metric: "read-share", value: database.readShare, unit: "ratio", nodeId: node.id },
          ],
        },
      ];
    });
  }
}

/** A database whose connections are nearly all taken, or that makes calls wait for one. */
export class ConnectionPoolRule extends DiagnosisRule {
  constructor() {
    super("connection-pool");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    return context.databases.flatMap((database): Diagnosis[] => {
      const node = nodeOf(context, database.nodeId);
      if (node === undefined) {
        return [];
      }
      const connections = resourceOf(node.resources, "connections");
      if (
        connections < OVERLOADED_TARGET &&
        database.connectionWaitMs <= CONNECTION_WAIT_LIMIT_MS
      ) {
        return [];
      }
      return [
        {
          rule: this.id,
          cause: "connection-pool-exhausted",
          severity: connections >= SATURATED_UTILIZATION ? "critical" : "warning",
          nodeId: node.id,
          evidence: [
            {
              metric: "connection-utilization",
              value: connections,
              unit: "ratio",
              nodeId: node.id,
            },
            {
              metric: "connection-wait",
              value: database.connectionWaitMs,
              unit: "ms",
              nodeId: node.id,
            },
          ],
        },
      ];
    });
  }
}

/** A queue whose workers cannot keep up with what is published. */
export class GrowingQueueRule extends DiagnosisRule {
  constructor() {
    super("growing-queue");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    return context.asyncPaths
      .filter((path) => !path.stable)
      .map((path): Diagnosis => ({
        rule: this.id,
        cause: "workers-cannot-keep-up",
        severity: "critical",
        nodeId: path.workerNodeId,
        evidence: [
          {
            metric: "published-rate",
            value: path.publishedPerSecond,
            unit: "per-second",
            nodeId: path.queueNodeId,
          },
          {
            metric: "worker-capacity",
            value: path.capacityPerSecond,
            unit: "per-second",
            nodeId: path.workerNodeId,
          },
        ],
      }));
  }
}

/** Retries sent at once, with no wait that grows, into something that is already overloaded. */
export class RetryStormRule extends DiagnosisRule {
  constructor() {
    super("retry-storm");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    return context.edges.flatMap((edge): Diagnosis[] => {
      const target = nodeOf(context, edge.to);
      const hasBackoff = edge.retryBackoff === "exponential" && edge.retryJitterRatio > 0;
      if (
        target === undefined ||
        edge.maxRetries < 1 ||
        hasBackoff ||
        (target.utilization < OVERLOADED_TARGET && target.rejectionRatio <= REJECTION_LIMIT)
      ) {
        return [];
      }
      return [
        {
          rule: this.id,
          cause: "retries-amplify-overload",
          severity: target.utilization >= SATURATED_UTILIZATION ? "critical" : "warning",
          nodeId: edge.from,
          edgeId: edge.id,
          evidence: [
            { metric: "max-retries", value: edge.maxRetries, unit: "count", nodeId: edge.from },
            {
              metric: "target-utilization",
              value: target.utilization,
              unit: "ratio",
              nodeId: target.id,
            },
            {
              metric: "target-rejections",
              value: target.rejectionRatio,
              unit: "ratio",
              nodeId: target.id,
            },
          ],
        },
      ];
    });
  }
}

/** A component the scenario takes down that has no second copy to carry on. */
export class SinglePointOfFailureRule extends DiagnosisRule {
  constructor() {
    super("single-point-of-failure");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    return context.failedNodeIds.flatMap((nodeId): Diagnosis[] => {
      const node = nodeOf(context, nodeId);
      if (node === undefined) {
        return [];
      }
      const hosts = context.nodes.filter((entry) => entry.kind === "physical-server");
      const redundant =
        node.kind === "physical-server" ? hosts.length > 1 : (node.replicas ?? 1) > 1;
      if (redundant) {
        return [];
      }
      const nested = context.nodes.filter((entry) => entry.hostId === node.id).length;
      return [
        {
          rule: this.id,
          cause: "failure-has-no-redundancy",
          severity: "critical",
          nodeId: node.id,
          evidence: [
            { metric: "replicas", value: node.replicas ?? 1, unit: "count", nodeId: node.id },
            ...(node.kind === "physical-server"
              ? [
                  {
                    metric: "nested-components",
                    value: nested,
                    unit: "count" as const,
                    nodeId: node.id,
                  },
                ]
              : []),
          ],
        },
      ];
    });
  }
}

/** A component that is a big part of the cost and does little. */
export class IdleCostRule extends DiagnosisRule {
  constructor() {
    super("idle-cost");
  }

  protected diagnose(context: DiagnosisContext): readonly Diagnosis[] {
    const total = context.totalCost;
    if (total === null || total <= 0) {
      return [];
    }
    return context.nodes.flatMap((node): Diagnosis[] => {
      const share = (node.cost ?? 0) / total;
      if (share < COSTLY_SHARE || node.utilization >= IDLE_UTILIZATION) {
        return [];
      }
      return [
        {
          rule: this.id,
          cause: "paying-for-idle-capacity",
          severity: "info",
          nodeId: node.id,
          evidence: [
            { metric: "cost-share", value: share, unit: "ratio", nodeId: node.id },
            { metric: "utilization", value: node.utilization, unit: "ratio", nodeId: node.id },
            { metric: "cost", value: node.cost ?? 0, unit: "cost", nodeId: node.id },
          ],
        },
      ];
    });
  }
}
