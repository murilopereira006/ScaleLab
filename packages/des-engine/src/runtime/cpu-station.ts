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
  servers: number;
  /** How fast each server runs, relative to one full core. */
  speed: number;
  totalCores: number;
  readonly pool: ResourcePool;
  readonly waiting: BoundedFifoQueue<CallRecord>;
  private coreArea = 0;
  private coresChangedAtMs: number;
  private measuredFromMs: number;
  private closed = false;

  constructor(
    totalCores: number,
    private readonly clock: VirtualClock,
  ) {
    this.totalCores = totalCores;
    this.servers = Math.max(1, Math.floor(totalCores));
    this.speed = totalCores / this.servers;
    this.pool = new ResourcePool(this.servers, clock);
    this.waiting = new BoundedFifoQueue<CallRecord>(Number.MAX_SAFE_INTEGER, clock);
    this.coresChangedAtMs = clock.now();
    this.measuredFromMs = clock.now();
  }

  /**
   * Changes the cores provisioned. Work already running keeps the speed it started at; calls that
   * start from now on run at the new one, and a cut takes effect as cores are given back.
   */
  resize(totalCores: number): void {
    const now = this.clock.now();
    this.coreArea += this.totalCores * (now - this.coresChangedAtMs);
    this.coresChangedAtMs = now;
    this.totalCores = totalCores;
    this.servers = Math.max(1, Math.floor(totalCores));
    this.speed = totalCores / this.servers;
    this.pool.resize(this.servers);
  }

  /** Ends the capacity of the station (see `ResourcePool.close`). */
  close(): void {
    if (!this.closed) {
      this.coreArea += this.totalCores * (this.clock.now() - this.coresChangedAtMs);
      this.coresChangedAtMs = this.clock.now();
      this.closed = true;
    }
    this.pool.close();
  }

  /** Core-milliseconds provisioned while the station was part of the node. */
  coreIntegralMs(): number {
    return this.closed
      ? this.coreArea
      : this.coreArea + this.totalCores * (this.clock.now() - this.coresChangedAtMs);
  }

  /** Average cores provisioned since the station was created or its stats reset. */
  meanTotalCores(): number {
    const now = this.clock.now();
    const elapsed = now - this.measuredFromMs;
    return elapsed <= 0
      ? this.totalCores
      : (this.coreArea + this.totalCores * (now - this.coresChangedAtMs)) / elapsed;
  }

  /** Starts measuring the cores provisioned again from now. */
  resetStats(): void {
    this.coreArea = 0;
    this.coresChangedAtMs = this.clock.now();
    this.measuredFromMs = this.clock.now();
  }

  /** CPU work, in milliseconds of one core, turned into time on one of these servers. */
  durationMs(workMs: number): number {
    return workMs / this.speed;
  }
}
