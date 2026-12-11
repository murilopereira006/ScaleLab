# Discrete-event engine benchmark

**Measured** by `bun tests/benchmarks/des-events.bench.ts --write`. The numbers describe one machine on one day: compare runs from the same machine, never absolute values from different ones.

- Date: 2026-12-11
- Processor: Intel(R) Core(TM) i7-7500U CPU @ 2.70GHz (4 logical processors)
- Memory: 15.5 GiB
- System: linux 6.8.0-151-generic (x64)
- Runtime: Bun 1.4.5
- Memory method: 300000 events scheduled at distinct times, the number of live objects counted by the runtime (`heapStats().objectCount` of `bun:jsc`) after full collections, before and after, median of 7 runs after one that warms up. It is what the scheduler keeps alive for each event that is waiting.
- Throughput method: a client calling two application servers in a row, 1,000 requests per second for 60 virtual seconds (360054 events), one warm-up run and the median of 7 timed with `performance.now()`.

| Measure                                      | Before  | After   |
| -------------------------------------------- | ------- | ------- |
| Objects kept alive per pending event         | 3.00    | 2.00    |
| Events handled per second (whole simulation) | 789,266 | 850,787 |

The benchmark covers the event queue and a small simulation. It says nothing about larger architectures or about the hybrid engine.

## How steady the figures are

- **Objects per pending event** was the same in every invocation: 3.00 before and 2.00 after. This is the figure the change is judged by. An earlier version of this benchmark measured bytes of heap instead, and it was dropped: it gave 158.7, 126.7 and 35.0 bytes for the same code in different invocations, so it was not a reliable measure.
- **Events per second** varies between invocations of the benchmark on this machine: 735,538 to 833,378 before (six invocations) and 830,542 to 928,432 after (eight invocations). The ranges overlap, so a gain in speed is **not established** by these runs; the median of the table above is one invocation, not a result.

What changed: the queue keeps one node per scheduled event, holding the time, the priority, the order and the event itself, where it kept a node, a wrapper with the handle of the event and, for a moment, a description of the event and a copy; and an event that comes out of the queue is no longer copied.
