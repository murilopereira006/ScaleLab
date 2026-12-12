import { describe, expect, it } from "vitest";
import { EventQueue } from "./event-queue";
import { eventPriority, type SimulationEvent } from "./simulation-events";

const everyEvent: readonly SimulationEvent[] = [
  { type: "request-arrival", sourceIndex: 0, epoch: 0 },
  { type: "call-arrive", callId: 1 },
  { type: "cpu-complete", callId: 1 },
  { type: "pool-complete", poolId: "h" },
  { type: "hold-complete", callId: 1 },
  { type: "call-return", callId: 1 },
  { type: "client-timeout", requestId: 1 },
  { type: "call-timeout", callId: 1 },
  { type: "retry-due", requestId: 1, parentCallId: null, stepIndex: 0, attempt: 1 },
  { type: "message-expire", channelKey: "q->w" },
  { type: "node-failure", nodeId: "n" },
  { type: "node-recovery", nodeId: "n" },
  { type: "health-update", nodeId: "n", replicaIndex: 0 },
  { type: "warmup-end" },
  { type: "user-ready", userId: 0 },
];

describe("eventPriority", () => {
  it("gives every kind of event its own rank", () => {
    const ranks = everyEvent.map(eventPriority);

    expect(new Set(ranks).size).toBe(everyEvent.length);
  });

  it("lets work that finishes go before the arrivals of the same instant", () => {
    const queue = new EventQueue<SimulationEvent>();
    for (const event of [...everyEvent].reverse()) {
      queue.push({ timeMs: 10, priority: eventPriority(event), payload: event });
    }

    const order: string[] = [];
    for (let entry = queue.pop(); entry !== undefined; entry = queue.pop()) {
      order.push(entry.payload.type);
    }

    expect(order).toEqual([
      "cpu-complete",
      "pool-complete",
      "hold-complete",
      "call-return",
      "client-timeout",
      "call-timeout",
      "retry-due",
      "message-expire",
      "node-failure",
      "node-recovery",
      "health-update",
      "warmup-end",
      "call-arrive",
      "request-arrival",
      "user-ready",
    ]);
  });
});
