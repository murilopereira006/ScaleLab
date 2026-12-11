# Analytical engine benchmark

Baseline **measured** by `bun run benchmark --write`. The numbers describe one machine on one day: compare runs from the same machine, never absolute values from different ones.

- Date: 2026-12-11
- Processor: Intel(R) Core(TM) i7-7500U CPU @ 2.70GHz (4 logical processors)
- Memory: 15.5 GiB
- System: linux 6.8.0-151-generic (x64)
- Runtime: Bun 1.4.5
- Method: 5 warm-up runs and 30 measured runs per size, timed with `performance.now()`, one analysis per run.
- Workload: a chain of application servers ending at a database, a cache beside the first server, a second request class that publishes to a queue consumed by a worker, 2000 requests per second at the peak.

| Application servers in the chain | Nodes | Median (ms) | Fastest (ms) | Slowest (ms) |
| -------------------------------- | ----- | ----------- | ------------ | ------------ |
| 10                               | 15    | 50.27       | 48.62        | 61.45        |
| 50                               | 55    | 51.23       | 50.44        | 65.45        |
| 100                              | 105   | 54.43       | 52.46        | 98.92        |
| 250                              | 255   | 59.39       | 57.38        | 75.57        |
| 500                              | 505   | 71.38       | 68.46        | 94.83        |

The benchmark measures the analytical engine only (no interface, no worker messaging). It does not measure, and says nothing about, the discrete-event or hybrid engines.
