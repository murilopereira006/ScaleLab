# Hybrid engine benchmark

**Measured** by `bun tests/benchmarks/hybrid.bench.ts --write`. The numbers describe one machine on one day: compare runs from the same machine, never absolute values from different ones.

- Date: 2026-12-11
- Processor: Intel(R) Core(TM) i7-7500U CPU @ 2.70GHz (4 logical processors)
- Memory: 15.5 GiB
- System: linux 6.8.0-151-generic (x64)
- Runtime: Bun 1.4.5
- Method: 1 warm-up run and 5 measured runs per rate, timed with `performance.now()`, each a whole run of 60 virtual seconds (steps of 100 ms).
- Architecture: a load balancer, a large fleet of servers for reads (sized to about 40% busy), servers of their own for writes, and a database that is about 75% busy. 0.3% of the requests are writes and reach the database; the rest are reads.

| Requests per second | Requests modeled in the run | Nodes fluid / discrete | Requests simulated one by one | Events of the discrete region | Median (s) | Fastest (s) | Slowest (s) |
| ------------------- | --------------------------- | ---------------------- | ----------------------------- | ----------------------------- | ---------- | ----------- | ----------- |
| 1,000               | 60,000                      | 5 / 0                  | 0                             | 0                             | 0.01       | 0.01        | 0.02        |
| 10,000              | 600,000                     | 5 / 0                  | 0                             | 0                             | 0.01       | 0.01        | 0.02        |
| 100,000             | 6,000,000                   | 5 / 0                  | 0                             | 0                             | 0.01       | 0.01        | 0.02        |
| 1,000,000           | 60,000,000                  | 3 / 2                  | 179,390                       | 1,076,340                     | 1.28       | 1.26        | 1.46        |

## What this says, and what it does not

- The traffic is **modeled**, not generated: reads, which are almost all of it, are an aggregated flow that costs the same at any rate. Only the writes and the nodes next to the busy database are simulated request by request, and that is the part that grows with the rate.
- The figure in the "one by one" column is the real size of the discrete work. A run in which most of the traffic reached a busy node would not be this cheap, and nothing here measures it.
- The time is for this architecture on this machine. It is not a statement about other architectures, other machines or about real traffic: the one-million-requests-per-second objective of the project refers to simulated traffic, and this is a measurement of one case of it.
- The database is sized for its share of the writes with a minimum of one core, so it is only busy enough to be simulated request by request (more than 70% by the analytical models) in the last row. In the other rows every node is a flow and the run costs a few hundredths of a second: those rows measure the cost of the flow, not of the discrete region.
- Time measured is that of the engine in one process: no interface, no worker messages, no frames sent to a page.

## Check of 2026-12-12

The figures above are of the commit that measured them. A later measurement, interleaved with that commit and the current one on the same machine (Intel Core i7-7500U, Bun 1.4.5, five rounds, the 60,000,000 requests row), gave 1.15 s (1.13 to 1.16) before the telemetry of section 8, 1.25 s (1.24 to 1.28) after it and 1.20 s (1.19 to 1.21) now. Higher figures seen on single invocations (1.57 to 1.88 s) were taken while the machine was busy with other work. The method and the other figures are in [des-engine.md](./des-engine.md).
