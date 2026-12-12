import type { PricingCatalog } from "../pricing/pricing-catalog";
import { priceItem, type CostResult } from "./cost-line";

export const BYTES_PER_GIB = 1024 ** 3;

/** What leaves the component toward the internet in the period. Traffic inside is not charged. */
export interface NetworkUsage {
  readonly componentId: string;
  readonly egressGib: number;
}

/** The messages a queue handled in the period. */
export interface QueueUsage {
  readonly componentId: string;
  readonly messages: number;
  /**
   * How many requests the provider bills for one message. Queues of the cloud usually bill the
   * send, the receive and the delete separately, so a message counts three times.
   */
  readonly billedRequestsPerMessage?: number;
}

export const DEFAULT_BILLED_REQUESTS_PER_MESSAGE = 3;

/** GiB sent out for a number of responses of a size: the way to turn traffic into `egressGib`. */
export function egressGibOf(responses: number, bytesPerResponse: number): number {
  return (responses * bytesPerResponse) / BYTES_PER_GIB;
}

/** Egress is charged for what is sent out, by the GiB. */
export function networkCost(
  usage: NetworkUsage,
  catalog: PricingCatalog,
  region: string,
): CostResult {
  return priceItem(catalog, region, usage.componentId, "network.egress-gib", usage.egressGib);
}

/** A queue is charged by the million requests, and a message is more than one request. */
export function queueCost(usage: QueueUsage, catalog: PricingCatalog, region: string): CostResult {
  const requests =
    usage.messages * (usage.billedRequestsPerMessage ?? DEFAULT_BILLED_REQUESTS_PER_MESSAGE);
  return priceItem(catalog, region, usage.componentId, "queue.million-messages", requests / 1e6);
}
