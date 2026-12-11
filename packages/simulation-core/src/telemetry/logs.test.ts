import { describe, expect, it } from "vitest";
import { LogBuffer } from "./logs";

function filled(): LogBuffer {
  const buffer = new LogBuffer(4);
  buffer.append({
    atMs: 1,
    level: "info",
    nodeId: "a",
    code: "node.recovered",
    message: "Node a is back",
  });
  buffer.append({
    atMs: 2,
    level: "warn",
    nodeId: "a",
    code: "request.rejected",
    message: "Queue of a is full",
  });
  buffer.append({
    atMs: 3,
    level: "error",
    nodeId: "b",
    code: "node.failed",
    message: "Node b went down",
  });
  buffer.append({
    atMs: 4,
    level: "warn",
    nodeId: null,
    code: "request.timeout",
    message: "Client gave up",
  });
  return buffer;
}

describe("synthetic log buffer", () => {
  it("marks every line as made up by the simulator and numbers them", () => {
    const lines = filled().list();
    expect(new Set(lines.map((line) => line.synthetic))).toEqual(new Set([true]));
    expect(lines.map((line) => line.id)).toEqual([0, 1, 2, 3]);
  });

  it("drops the oldest lines past its capacity but remembers how many it wrote", () => {
    const buffer = filled();
    buffer.append({ atMs: 5, level: "info", nodeId: null, code: "x", message: "m" });
    expect(buffer.size).toBe(4);
    expect(buffer.written).toBe(5);
    expect(buffer.list()[0]?.id).toBe(1);
  });

  it("searches by level, node, text, code and time, all together", () => {
    const buffer = filled();
    expect(buffer.search({ minLevel: "warn" }).map((l) => l.id)).toEqual([1, 2, 3]);
    expect(buffer.search({ nodeId: "a" }).map((l) => l.id)).toEqual([0, 1]);
    expect(buffer.search({ text: "QUEUE" }).map((l) => l.id)).toEqual([1]);
    expect(buffer.search({ text: "node." }).map((l) => l.id)).toEqual([0, 2]);
    expect(buffer.search({ code: "node.failed" }).map((l) => l.id)).toEqual([2]);
    expect(buffer.search({ fromMs: 2, toMs: 3 }).map((l) => l.id)).toEqual([1, 2]);
    expect(buffer.search({ minLevel: "warn", nodeId: "a" }).map((l) => l.id)).toEqual([1]);
    expect(buffer.search({ limit: 2 }).map((l) => l.id)).toEqual([2, 3]);
    expect(buffer.search({ limit: 0 })).toEqual([]);
  });

  it("refuses a capacity that is not a positive integer", () => {
    expect(() => new LogBuffer(0)).toThrow(RangeError);
  });

  it("limits the lines of one kind per second so a flood cannot push out the rare ones", () => {
    const buffer = new LogBuffer(100, 3);
    buffer.append({ atMs: 100, level: "error", nodeId: "a", code: "node.failed", message: "down" });
    for (let index = 0; index < 50; index += 1) {
      buffer.append({
        atMs: 200 + index,
        level: "warn",
        nodeId: "a",
        code: "call.rejected",
        message: "full",
      });
    }
    buffer.append({
      atMs: 1200,
      level: "warn",
      nodeId: "a",
      code: "call.rejected",
      message: "full",
    });

    expect(buffer.search({ code: "call.rejected" })).toHaveLength(4);
    expect(buffer.search({ code: "node.failed" })).toHaveLength(1);
    expect(buffer.suppressed).toBe(47);
    expect(() => new LogBuffer(10, 0)).toThrow(RangeError);
  });
});
