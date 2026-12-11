import type { VirtualClock } from "../clock/virtual-clock";
import { BoundedFifoQueue } from "../queues/bounded-fifo-queue";
import { ResourcePool } from "../resources/resource-pool";
import type { CallRecord } from "./records";

/**
 * The CPU of a node: as many servers as whole cores, each running at the speed that makes the
 * total capacity equal to the cores provisioned (half a core is one server at half speed), the
 * same reading of cores as the analytical engine. Calls wait in arrival order for a free core.
 */
export class CpuStation {
  readonly servers: number;
  /** How fast each server runs, relative to one full core. */
  readonly speed: number;
  readonly pool: ResourcePool;
  readonly waiting: BoundedFifoQueue<CallRecord>;

  constructor(
    readonly totalCores: number,
    clock: VirtualClock,
  ) {
    this.servers = Math.max(1, Math.floor(totalCores));
    this.speed = totalCores / this.servers;
    this.pool = new ResourcePool(this.servers, clock);
    this.waiting = new BoundedFifoQueue<CallRecord>(Number.MAX_SAFE_INTEGER, clock);
  }

  /** CPU work, in milliseconds of one core, turned into time on one of these servers. */
  durationMs(workMs: number): number {
    return workMs / this.speed;
  }
}
