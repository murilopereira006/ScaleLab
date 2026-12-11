import type { ProcessorSharingPool } from "../host/processor-sharing-pool";

/** What a physical server owns while a run is in progress: the CPU its nested nodes share. */
export interface HostRuntime {
  readonly hostId: string;
  /** Processor sharing of the host's cores among every running task of the nested nodes. */
  readonly cpu: ProcessorSharingPool;
  /** The disk of the server, shared by the nested nodes, as a single device. */
  readonly disk: ProcessorSharingPool;
  /** Operations per second the disk does when it has the device to itself. */
  readonly diskIops: number;
}
