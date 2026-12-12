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

## Check of 2026-12-12

Running the benchmark again after section 11 showed the largest chain taking about 680 ms (median) instead of the 71 ms above. Measuring the commits one by one on the same machine (Intel Core i7-7500U, Bun 1.4.5, the method above, the 500-server row) found where it came from: 71.9 ms at `4771f55` (the commit that took the figures above), 71.6 ms at `93c146e`, and 919.9 ms at `a919482`, the commit that modeled load balancing strategies. That commit looked for the balancer of each node by going through every step of every class, for each node, and for each of the several times the engine asks, so the work grew with the number of nodes times the number of steps. The small chains were not affected (they took the same time there, and got faster with later changes to the engine).

The fix reads the steps once and answers for each node by a look-up (`createReplicaShareCalculator`). The results do not change (the regression fixtures of `tests/models` are the same file before and after).

| Application servers in the chain | Before the fix, median (ms) | After the fix, median (ms) | Figure of 2026-12-11, median (ms) |
| -------------------------------- | --------------------------- | -------------------------- | --------------------------------- |
| 10                               | 26.2                        | 26.1                       | 50.3                              |
| 50                               | 29.7                        | 27.4                       | 51.2                              |
| 100                              | 36.6                        | 30.2                       | 54.4                              |
| 250                              | 118.3                       | 37.3                       | 59.4                              |
| 500                              | 675.9                       | 49.1                       | 71.4                              |

The figures of the last column are those of the table above, taken on 2026-12-11 on the same machine. The first rows are faster than then because of later changes to the engine; the 500-server row is faster than then, and no longer grows faster than the number of nodes.
