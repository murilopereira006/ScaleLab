import { describe, expect, it } from "vitest";
import { findCatalog } from "../catalogs";
import { BYTES_PER_GIB, egressGibOf, networkCost, queueCost } from "./network-queue-cost";

const generic = findCatalog("generic");
const aws = findCatalog("aws-us-east-1");
if (generic === undefined || aws === undefined) {
  throw new Error("A catalog is missing.");
}
// Generic: 0.09 per GiB out, 0.50 per million requests. AWS us-east-1: 0.09 and 0.40.

describe("network cost", () => {
  it("turns responses into GiB and charges the GiB sent out", () => {
    const gib = egressGibOf(2_000_000, 50_000);
    expect(gib).toBeCloseTo(100_000_000_000 / BYTES_PER_GIB, 9);

    const result = networkCost({ componentId: "api", egressGib: 1000 }, generic, "generic");
    expect(result.lines[0]).toMatchObject({
      item: "network.egress-gib",
      quantity: 1000,
      unit: "gib",
    });
    expect(result.lines[0]?.amount).toBeCloseTo(90, 9);
  });

  it("charges nothing for nothing sent, and says when the region has no price", () => {
    expect(networkCost({ componentId: "api", egressGib: 0 }, generic, "generic").lines).toEqual([]);
    expect(
      networkCost({ componentId: "api", egressGib: 5 }, aws, "elsewhere").missing,
    ).toHaveLength(1);
  });
});

describe("queue cost", () => {
  it("bills each message as the send, the receive and the delete, by the million", () => {
    const result = queueCost({ componentId: "queue", messages: 10_000_000 }, aws, "us-east-1");
    // 10 million messages are 30 million requests, at 0.40 per million.
    expect(result.lines[0]?.quantity).toBeCloseTo(30, 9);
    expect(result.lines[0]?.amount).toBeCloseTo(12, 9);
  });

  it("uses the number of billed requests it is given", () => {
    const result = queueCost(
      { componentId: "queue", messages: 4_000_000, billedRequestsPerMessage: 1 },
      generic,
      "generic",
    );
    expect(result.lines[0]?.amount).toBeCloseTo(2, 9);
  });
});
