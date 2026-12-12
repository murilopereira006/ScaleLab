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

## Regression check of 2026-12-12

After the telemetry of section 8, the paths by version and the live reconfiguration, single measurements of the engine looked 25% to 30% slower than the figures above. This section says what was measured to find out why, and what changed.

**Method.** The same throughput scenario as above (a client calling two application servers, 1,000 requests per second for 60 virtual seconds, 360,054 events; one warm-up run and the median of 7 timed runs of `runDiscreteEventSimulation`), run by a script that is not part of the repository, in a separate checkout of each commit that is compared. The invocations are interleaved (commit A, B, C, current, then again), six rounds, so that a change in the load of the machine moves all of them together; the table gives the median of the six medians and the range. Hybrid: the benchmark of the repository (`tests/benchmarks/hybrid.bench.ts`), the median of the 60,000,000 requests row, five rounds interleaved the same way.

**Machine.** Intel Core i7-7500U (2 cores, 4 threads) at 2.70 GHz, Bun 1.4.5, Linux, with a desktop session open. Load average 1.7 to 2.8 during the runs. These are the numbers of this machine under these conditions, not a statement about others.

| Commit    | What it is                                                                | Events per second (median, range) |
| --------- | ------------------------------------------------------------------------- | --------------------------------- |
| `2cb6030` | before the telemetry of section 8                                         | 939,651 (912,393 to 982,425)      |
| `0a8cc3b` | after the telemetry, before the paths by version                          | 882,145 (857,650 to 950,033)      |
| `80acebc` | after the interventions saved in the project, before the paths by version | 880,222 (829,076 to 888,287)      |
| current   | paths by version, live reconfiguration and the optimizations below        | 920,896 (871,826 to 937,935)      |

| Commit    | Hybrid, 60,000,000 modeled requests (median seconds, five rounds) |
| --------- | ----------------------------------------------------------------- |
| `2cb6030` | 1.15 (1.13 to 1.16)                                               |
| `0a8cc3b` | 1.25 (1.24 to 1.28)                                               |
| current   | 1.20 (1.19 to 1.21)                                               |

**What was found.**

- The figures of 568,000 to 640,000 events per second and of 1.57 to 1.88 s for the hybrid, seen earlier, were the machine under load (builds and test runs going on at the same time). Measured alone and interleaved, the engine stayed within 6% of its figure before the telemetry. They are not a regression.
- The telemetry of section 8 cost about 6% to 8% of the throughput (`2cb6030` to `0a8cc3b`) and about 8% of the hybrid time. The paths by version and the reconfiguration cost about 0% to 2% (`0a8cc3b` to `80acebc` to the commit before the optimizations, inside the noise of a few percent between invocations).
- A profile of the throughput scenario shows where the time goes: the dispatch of events (about 20%) and the heap of the scheduler (about 25%), not the telemetry.

**What was changed, with the same results bit for bit** (the tests of determinism, of the reference scenarios and of the models passed without changing a number):

- The counters of a connection are found once for each step of each path instead of building a key for each call. The tracing of spans does nothing when tracing is off, and the text of the log lines of a failure or a retry is made only when there is a log.
- The latency histogram looks for the bucket with a loop instead of a closure.
- The bisection that finds the characteristic time of a cache (and the warm-up time) stops when no number is left between its two ends, which is exactly where the 120 steps would have ended anyway. An analysis of an architecture with a cache went from 44 ms to 17 ms (the sums over the popularity classes also became plain loops).

After these changes the throughput of the engine is within about 2% of the figure before the telemetry (920,896 against 939,651, ranges that overlap), and the hybrid within about 4% (1.20 s against 1.15 s). The gain over the commit before the optimizations is about 4.6% (880,222 to 920,896). A gain beyond that is not established by these runs.

## Tests that take long, and why they failed

Three tests failed with a timeout of 5 s now and then, in a full run with the machine busy: the property test of the flow conservation of the analytical engine (40 analyses of an architecture with a cache), the invariants of the engine with caches, databases and queues (three simulations for each generated case) and the long run of the cache (two simulations of 120 virtual seconds). Repeating them until they passed did not explain anything, so they were timed:

- Alone they took 1.3 s, 2.5 s and 2.0 s: a quarter to a half of the limit. In a full run on this 4-thread machine the test files run side by side, and what was a half of the limit became more than the limit when something else (a build, a browser, the end-to-end tests) took the processor at the same time. That is the cause: the work of the tests is large and the limit left little margin, not a defect of the engines.
- The largest share of the analytical test was the solver of the cache (see above): 44 ms for each analysis. Making it 2.6 times faster, with the same results, took the test from about 1.3 s to about 1.0 s.
- The three tests now have a budget of their own (20 s, written in the test with the reason), which is a margin for a machine that is shared and not what makes them pass: in three full runs on a free machine they took 1.0 to 1.2 s, 1.3 to 1.6 s and 1.8 to 2.3 s. No test lost any of its cases.

## Check after section 11

The same throughput scenario as above, three invocations of `bun tests/benchmarks/des-events.bench.ts` on the machine with nothing else running (Intel Core i7-7500U, Bun 1.4.5): 936,764, 932,742 and 930,729 events per second (median 932,742). Before the telemetry of section 8 the figure was 939,651; after the optimizations of the adjustment before section 10, 920,896. Section 11 did not touch the engine's code except for the version number (1.1.0), so the figure is that of the engine as it was, within what these runs vary by. The hybrid engine at 1,000,000 requests per second of modeled traffic (60,000,000 requests) took 1.23 s (median of its runs), against 1.20 s in the check of 2026-12-12 and 1.15 s before the telemetry. They are three single invocations: do not read the 2.5% between them as a change.
