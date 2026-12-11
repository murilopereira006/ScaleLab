import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  bytes,
  calculateMeanInterArrivalTime,
  calculateRequestsInWindow,
  convertBytesToGibibytes,
  convertBytesToMebibytes,
  convertMillisecondsToSeconds,
  convertSecondsToMilliseconds,
  gibibytes,
  kibibytes,
  mebibytes,
  milliseconds,
  requestsPerSecond,
  seconds,
} from "./index";

describe("time units", () => {
  it("converts seconds to milliseconds", () => {
    expect(convertSecondsToMilliseconds(seconds(1.5))).toBe(1500);
  });

  it("round-trips between seconds and milliseconds", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1e9, noNaN: true }), (value) => {
        const roundTripped = convertMillisecondsToSeconds(
          convertSecondsToMilliseconds(seconds(value)),
        );

        expect(roundTripped).toBeCloseTo(value, 6);
      }),
    );
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])("rejects %s", (invalidValue) => {
    expect(() => milliseconds(invalidValue)).toThrow(RangeError);
    expect(() => seconds(invalidValue)).toThrow(RangeError);
  });
});

describe("data size units", () => {
  it("uses binary multiples", () => {
    expect(kibibytes(1)).toBe(1024);
    expect(mebibytes(1)).toBe(1_048_576);
    expect(gibibytes(1)).toBe(1_073_741_824);
  });

  it("converts bytes back to larger units", () => {
    expect(convertBytesToMebibytes(mebibytes(3))).toBe(3);
    expect(convertBytesToGibibytes(gibibytes(2))).toBe(2);
  });

  it("rejects negative sizes", () => {
    expect(() => bytes(-1)).toThrow(RangeError);
  });
});

describe("rate units", () => {
  it("calculates the expected requests in a window", () => {
    expect(calculateRequestsInWindow(requestsPerSecond(200), milliseconds(500))).toBe(100);
  });

  it("calculates the mean inter-arrival time", () => {
    expect(calculateMeanInterArrivalTime(requestsPerSecond(250))).toBe(4);
  });

  it("rejects the inter-arrival time of a zero rate", () => {
    expect(() => calculateMeanInterArrivalTime(requestsPerSecond(0))).toThrow(RangeError);
  });

  it("rejects negative rates", () => {
    expect(() => requestsPerSecond(-5)).toThrow(RangeError);
  });
});
