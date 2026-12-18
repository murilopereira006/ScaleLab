import { describe, expect, it } from "vitest";
import type { AcceptedIntervention } from "../../simulation";
import { buildOutages, nodesDownAt } from "./failures";
import { buildIntervention } from "./intervention-controls";

const accepted = (
  id: string,
  at: number,
  action: Parameters<typeof buildIntervention>[2],
): AcceptedIntervention => ({
  id,
  effectiveFromMs: at,
  intervention: buildIntervention(id, at, action),
});

describe("outages", () => {
  it("pair each failure with the recovery that ends it", () => {
    const outages = buildOutages([
      accepted("a", 1000, { kind: "fail-node", nodeId: "db" }),
      accepted("b", 3000, { kind: "recover-node", nodeId: "db" }),
      accepted("c", 5000, { kind: "fail-node", nodeId: "api" }),
    ]);
    expect(outages).toEqual([
      { nodeId: "db", downFromMs: 1000, upAtMs: 3000 },
      { nodeId: "api", downFromMs: 5000, upAtMs: null },
    ]);
  });

  it("count a node that fails again after it recovered as a second outage", () => {
    const outages = buildOutages([
      accepted("a", 1000, { kind: "fail-node", nodeId: "db" }),
      accepted("b", 2000, { kind: "recover-node", nodeId: "db" }),
      accepted("c", 4000, { kind: "fail-node", nodeId: "db" }),
    ]);
    expect(outages).toHaveLength(2);
    expect(outages[1]?.upAtMs).toBeNull();
  });

  it("ignore a second failure of a node that is already down, a recovery of one that is up, and scaling", () => {
    const outages = buildOutages([
      accepted("a", 500, { kind: "recover-node", nodeId: "db" }),
      accepted("b", 1000, { kind: "fail-node", nodeId: "db" }),
      accepted("c", 1500, { kind: "fail-node", nodeId: "db" }),
      accepted("d", 2000, { kind: "scale-node-replicas", nodeId: "api", replicas: 3 }),
    ]);
    expect(outages).toEqual([{ nodeId: "db", downFromMs: 1000, upAtMs: null }]);
  });
});

describe("nodes down at a moment", () => {
  const outages = [
    { nodeId: "api", downFromMs: 2000, upAtMs: 5000 },
    { nodeId: "db", downFromMs: 4000, upAtMs: null },
  ];

  it("are none before the first failure takes effect", () => {
    expect(nodesDownAt(outages, 1000)).toEqual([]);
  });

  it("are the ones that failed and have not come back", () => {
    expect(nodesDownAt(outages, 4500)).toEqual(["api", "db"]);
    expect(nodesDownAt(outages, 5000)).toEqual(["db"]);
  });
});
