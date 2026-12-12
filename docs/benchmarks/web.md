# Web application: bundles, startup and canvas

Measured on 2026-12-12 on the same machine and with the same method, before and after the changes of the commit `perf(web): optimize large architecture rendering`. "Before" is commit `dc58056`, built in a separate worktree. The scripts are in `tests/benchmarks` and can be run again: `bun tests/benchmarks/startup.bench.ts label=dist ...` and `bun tests/benchmarks/canvas.bench.ts`. The two generated reports are [web-startup.md](./web-startup.md) and [web-canvas.md](./web-canvas.md); this page compares them with the figures before. All of it is headless Chrome on a laptop with a desktop session open: the numbers say what happened here, nothing more.

## What the main bundle holds

Share of the main chunk by source size (before the changes; sizes are of the original files, so they say where the weight is and not what it is after minification): React DOM 24%, the application code 20% (with the two languages of the interface), Zod 14%, Dexie 10%, React Flow 11%, the workspace packages (`application`, `simulation-core`, `analytical-engine`, `domain`, `education`, `advisor`, `cost-estimator`) about 12%. ECharts (512 kB) and PixiJS (287 kB) were already in chunks of their own, loaded when a simulation is shown.

## What changed

- **The panels of the bottom region load when their tab is first opened** (Simulation, Advisor, Scenarios, Cost, Learn, C4, Systems, Preview, Workload). With them leave the engines they use, the price lists, the lessons and the C4 view. The panel of request classes is open at the start and stays in the main chunk, and so does the validation count of its tab.
- **IndexedDB and its library load when the project is first read**, a moment after the editor is on screen, in a chunk of their own (99 kB, 32 kB compressed).
- **The canvas keeps the identity of every element that did not change** (node and edge objects), so a drag, a selection or a measurement touches only the elements it concerns, and it draws only the components in view from 100 components on (`onlyRenderVisibleElements`). The functions are the same and the precision does not change: this is only about what the page redraws.

Nothing was removed to make the bundle smaller: ECharts and PixiJS stay (they are what draw the charts and the flow of requests), only later.

## Bundle sizes

| Chunk                                                                              | Before (kB)           | Before, compressed | After (kB)                                                                       | After, compressed                                                          |
| ---------------------------------------------------------------------------------- | --------------------- | ------------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Main (`index`)                                                                     | 1,049.07              | 322.10             | 836.92                                                                           | 261.92                                                                     |
| Main style sheet                                                                   | 39.12                 | 7.73               | 39.89                                                                            | 7.90                                                                       |
| IndexedDB (`src`)                                                                  | in the main chunk     |                    | 98.95                                                                            | 31.70                                                                      |
| Learn, C4, Systems, Scenarios, Advisor, Cost, Simulation, Preview, Workload panels | in the main chunk     |                    | 30.09 + 10.53 + 2.60 + 7.72 + 17.93 + 10.60 + 32.30 + 4.55 + 5.08 (121.4 in all) | 9.50 + 3.50 + 1.01 + 2.77 + 5.66 + 2.86 + 8.88 + 1.33 + 1.69 (37.2 in all) |
| Shared by the lazy panels (`resolve-cost-settings`, `run-client`)                  | in the main chunk     |                    | 13.01 + 1.62                                                                     | 3.98 + 0.75                                                                |
| ECharts (lazy, as before)                                                          | 511.87                | 173.25             | 511.87                                                                           | 173.25                                                                     |
| PixiJS flow canvas (lazy, as before)                                               | 287.16                | 89.27              | 287.22                                                                           | 89.32                                                                      |
| Workers (analytical, run, streaming)                                               | 131.4 + 223.7 + 225.0 |                    | 131.4 + 223.7 + 225.0                                                            |                                                                            |

The main chunk fell by 212 kB (20%), and by 60 kB compressed (19%). The warning of the build about chunks over 500 kB still shows: the main chunk (React, React Flow, Zod, the application) is over it, and ECharts too, which is loaded on demand.

## Startup

With the processor slowed four times and the network at Slow 4G, no cache, the median of 7 runs:

| Build  | Time until the editor is usable (ms) | JavaScript downloaded before that (kB) |
| ------ | ------------------------------------ | -------------------------------------- |
| Before | 6,545                                | 1,025                                  |
| After  | 5,436 (−17%)                         | 817                                    |

## Canvas

A client calling a binary tree of application servers, imported from a project file; the median of 3 runs, each in a fresh browser; panning and dragging a node for 2 s each.

| Components | Time to appear (ms), before → after | Pan (frames/s) | Worst pan frame (ms) | Drag a node (frames/s) | Blocked by long tasks (ms) | JS heap (MB) |
| ---------- | ----------------------------------- | -------------- | -------------------- | ---------------------- | -------------------------- | ------------ |
| 10         | 146 → 108                           | 60.0 → 60.0    | 17 → 17              | 60.0 → 59.7            | 0 → 0                      | 12.0 → 10.9  |
| 100        | 234 → 286                           | 58.7 → 59.4    | 83 → 50              | 59.1 → 59.4            | 333 → 222                  | 56.3 → 19.7  |
| 300        | 545 → 560                           | 57.6 → 59.4    | 83 → 50              | 59.4 → 53.7            | 644 → 646                  | 65.4 → 45.5  |
| 500        | 898 → 721                           | 53.1 → 57.1    | 100 → 33             | 57.6 → 55.9            | 1,579 → 786                | 35.1 → 31.6  |

Reading it honestly: the large diagrams pan more smoothly (500 components: from 53 to 57 frames per second, the worst frame from 100 to 33 ms) and block the page about half as long, and the time to appear at 500 components fell by about a fifth. The differences at 100 and 300 components are inside what these runs vary by (three runs, one machine, headless): do not read them as gains or losses. Dragging a node in the largest diagrams is a little slower than before in the medians (about 54 to 56 frames per second against 58 to 59); that is within the variation too, but it is not a gain. The limits of the import (500 components) cap what the editor will be asked to draw.

## Not measured

Frame rate and memory of the simulation views (the PixiJS flow canvas and the charts) were not measured here: the particles are sampled and already off under reduced motion, and the budget of a run (see [the discrete-event engine](../mathematical-models/discrete-event-engine.md)) bounds what the engines do. Memory comes from `performance.memory`, which only Chromium has, and it is coarse.
