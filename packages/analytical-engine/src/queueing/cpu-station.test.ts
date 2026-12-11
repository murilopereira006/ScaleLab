import { describe, expect, it } from "vitest";
import { analyzeCpuStation } from "./cpu-station";
import { analyzeMMc } from "./queue-models";

describe("analyzeCpuStation", () => {
  it("is an M/M/c queue with one server per whole core", () => {
    // 4 cores, 10 ms of CPU per request: 400 requests per second at full load.
    const station = analyzeCpuStation(300, 10, 4);

    expect(station.servers).toBe(4);
    expect(station.utilization).toBeCloseTo(0.75, 12);
    expect(station.meanWaitSeconds).toBeCloseTo(analyzeMMc(300, 100, 4).meanWaitSeconds, 12);
  });

  it("models half a core as one server at half speed, keeping the total capacity", () => {
    const station = analyzeCpuStation(30, 10, 0.5);

    expect(station.servers).toBe(1);
    expect(station.serviceRate).toBeCloseTo(50, 12);
    expect(station.utilization).toBeCloseTo(0.6, 12);
  });

  it("spreads fractional cores over whole servers: 2.5 cores are two servers at 1.25x speed", () => {
    const station = analyzeCpuStation(100, 10, 2.5);

    expect(station.servers).toBe(2);
    expect(station.serviceRate).toBeCloseTo(125, 12);
    expect(station.utilization * station.servers * station.serviceRate).toBeCloseTo(100, 10);
  });

  it("is unstable when the CPU demand reaches the capacity", () => {
    expect(analyzeCpuStation(400, 10, 4).isStable).toBe(false);
  });
});
