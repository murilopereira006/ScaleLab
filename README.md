# ScaleLab

**An interactive laboratory for system design, software architecture, and scalability.**

*Don't just design systems. Experiment with them.*

![Status](https://img.shields.io/badge/status-release%20candidate-yellow)
![Focus](https://img.shields.io/badge/focus-system%20design-blue)
[![License: SEUL v1.0](https://img.shields.io/badge/License-SEUL%20v1.0-blue.svg)](./LICENSE)

## Overview

ScaleLab is an educational system design simulator designed to bridge the gap between architectural diagrams and the dynamic behavior of distributed systems.

Instead of drawing static diagrams, users can build architectures on an interactive canvas, simulate workloads, identify bottlenecks, introduce failures, and evaluate the performance and cost of architectural decisions.

From a personal computer hosting an application and a database to a distributed cloud architecture handling a modeled workload of one million requests per second, ScaleLab aims to make system behavior observable, measurable, and understandable.

ScaleLab is for **learning and teaching** system design: it is a place to try an architecture, break it, fix it and see why, with the assumptions of every model in plain sight. It is not a tool for sizing real production systems.

## Core capabilities

These capabilities are implemented in this version. What the numbers mean, and what they leave out, is in [Accuracy and limitations](#accuracy-and-limitations).

| Capability | Description |
| --- | --- |
| Canvas | Drag-and-drop architecture editor with connected infrastructure and software components. |
| Simulation Engine | Analytical modeling, discrete-event simulation (DES), and hybrid fluid simulation. |
| Observability | Request flows, latency percentiles, throughput, errors, queues, and resource utilization. |
| Advisor | Evidence-based recommendations and testable architecture patches. |
| Cost Estimator | Compare estimated cloud and self-hosted infrastructure costs. |
| Academy | Contextual educational material, video segments, and practical exercises. |
| Challenges | System design exercises evaluated against service-level objectives (SLOs). |

## How it works

1. Build an architecture using the component catalog.
2. Configure resources, request classes, traffic patterns, and failure scenarios.
3. Run a simulation and observe how requests propagate through the system.
4. Identify resource contention, saturation, and cascading failures.
5. Modify the architecture or test an Advisor recommendation.
6. Compare performance, reliability, and estimated cost under equivalent workloads.

```mermaid
flowchart LR
    U[Clients] --> LB[Load Balancer]
    LB --> A1[API Server 1]
    LB --> A2[API Server 2]
    A1 --> C[(Redis Cache)]
    A2 --> C
    A1 -->|Cache miss| DB[(SQL Database)]
    A2 -->|Cache miss| DB
    A1 --> Q[Message Queue]
    A2 --> Q
    Q --> W[Worker]
    W --> DB
```

## Simulation architecture

ScaleLab is designed around three complementary simulation approaches:

- **Analytical engine:** fast estimates and live feedback while editing the canvas; also a reference for validating DES under compatible mathematical assumptions.
- **Discrete-event simulation:** detailed modeling of arrivals, service times, queues, resource contention, timeouts, and failures.
- **Hybrid fluid + DES:** aggregated traffic for suitable components and detailed events for selected components. The target is to support modeled workloads of up to one million RPS, subject to performance and accuracy validation.

```mermaid
flowchart TD
    G[Architecture Graph] --> P[Simulation Planner]
    W[Workload Configuration] --> P
    P --> A[Analytical Engine]
    P --> H[Hybrid Simulation]
    H --> F[Aggregated Flow]
    H --> D[Discrete Events]
    A --> M[Metrics]
    F --> M
    D --> M
    M --> V[Visualization]
    M --> R[Advisor]
    R --> T[Comparative Experiment]
```

### Modeling principles

- Request classes describe intent; nodes determine behavior and routing through available connections.
- CPU, memory, storage, connection pools, and concurrency are modeled as distinct resources.
- Applications deployed on the same host compete for shared resources.
- Bounded queues and timeouts expose overload and load shedding.
- Cache hit ratios can be estimated from workload popularity, memory, and expiration assumptions.
- Asynchronous jobs have independent lifecycles and metrics.
- Live interventions are recorded against the virtual simulation clock.
- Independent seeded random streams enable reproducible, controlled comparisons.
- Logical C4 architecture and physical deployment remain independent representations of the same model.

## Example experiment

Consider an application and a SQL database running on the same physical server. As traffic increases, the database may saturate its connection pool or storage capacity, causing request latency and queue lengths to grow.

ScaleLab is intended to let users test alternatives such as adding a cache, separating the database onto another host, introducing a load balancer, or moving expensive operations to asynchronous workers.

The goal is not to prescribe a universal architecture, but to reveal the trade-offs of each decision.

## Educational scope

- System design and distributed systems
- Software architecture and C4 modeling
- Queueing theory and performance engineering
- Horizontal and vertical scaling
- Caching, load balancing, and asynchronous messaging
- Reliability, backpressure, retries, and cascading failures
- Capacity planning and infrastructure economics

The challenge catalog has a home blog, a URL shortener, a tasks API, and a Black Friday traffic scenario, each judged by latency, errors, and a budget. Four free architecture templates (simple monolith, web-queue-worker, cache-aside, home server) are there to start from, and every component explains in the inspector how it is modeled.

## Local-first and self-hosted

ScaleLab is **not a service**. There is no account, no server of ours and nothing to sign up for: the application is a set of static files that runs in your browser, on your machine, and the projects you build stay there. It is meant to be installed and used locally by anyone who has the source code, under the terms of the license below. Nothing about your projects, architectures, simulations or settings is sent anywhere, and the application has no analytics or tracking.

## Requirements

| | What was tested | Estimate only (not tested) |
| --- | --- | --- |
| Machine | Intel Core i7-7500U (2 cores, 4 threads), 15.5 GiB of memory, Ubuntu 24.04, Linux 6.8 | Any 64-bit machine with 2 cores and 4 GiB of memory should do; 8 GiB or more is more comfortable for the largest diagrams |
| Runtime | Bun 1.4.5 (Node.js 22.23 is also installed there; the workspace asks for Node 22.12 or newer) | Bun 1.4 or newer |
| Browser | Google Chrome 146 (the application and the end-to-end tests); Playwright's Chromium | Current Firefox and Safari have not been tried. The application uses Web Workers, IndexedDB and ES modules |
| Docker (optional) | Docker 29.10 with Compose, from the snap package | Any recent Docker with Compose v2 |
| Disk | The repository with its dependencies, and a 57 MB image if you use Docker | |
| Network | Only to get the source code and to install the dependencies (or to build the image) | None after that |

## Install and run (Bun)

```bash
git clone <the address you got the source code from> scalelab && cd scalelab
bun install            # installs the dependencies of the whole workspace
bun run dev            # opens the editor with hot reload on http://localhost:5173
```

To run the production build instead: `bun run build && bun run preview`.

## Run with Docker Compose

```bash
docker compose up --build   # builds the image on this machine, then open http://localhost:8080
docker compose down         # stops it
```

The image is built from this source code and never pulled from, or pushed to, a registry of ours: there is none. It runs as a user that is not root, with a read-only file system, and listens only on `127.0.0.1` (this machine) unless you change `compose.yaml`. For `no-new-privileges` on engines that allow it, add the optional file: `docker compose -f compose.yaml -f compose.hardened.yaml up --build` (the snap package of Docker on Ubuntu does not start the image with it, so it is not the default). More in [docs/self-hosting.md](./docs/self-hosting.md).

## Develop, test and build

```bash
bun run check          # formatting, lint, types and every unit, integration and property test
bun run build          # production build of the web application, in apps/web/dist
bun run preview        # serve the production build locally
E2E_BROWSER_CHANNEL=chrome bun run test:e2e   # end-to-end tests; omit the variable to use Playwright's Chromium
E2E_BASE_URL=http://127.0.0.1:8080 bun run test:e2e   # the same tests against a running container
bun run audit          # audit the dependencies against the npm registry (needs the network)
```

The end-to-end tests need a browser: Chrome installed on the machine (`E2E_BROWSER_CHANNEL=chrome`) or Playwright's Chromium (`bunx playwright install chromium`, which downloads it). Press `?` in the editor for the keyboard shortcuts.

## Works offline

After the dependencies are installed (or the image is built), ScaleLab needs no internet connection. The fonts are the ones of your system, the icons and the charts are drawn by the application, and the engines, the price lists, the templates, the challenges and the documentation of each component are inside it. An end-to-end test (`tests/e2e/offline.spec.ts`) blocks every request to any other host and runs a challenge, a simulation, a scenario comparison, the Advisor and the cost estimate; it fails if the page tries to reach anything outside. The only things that point outside are optional links: where each price was read (AWS pages) and the React Flow credit on the canvas. They are references, not needed to use the application.

## Your projects: where they live, export, import and backup

The project you are editing is saved automatically **in your browser** (IndexedDB), for this browser and this address (so another browser, another port or another machine has its own). Clearing the data of the site deletes it. To keep a copy, or to move a project, use **Export**: it downloads a `.scalelab.json` file that holds the whole project (architecture, request classes, workload, seed, interventions, saved scenarios, objectives and cost settings). **Import** reads such a file back, checks it in the background (size, shape, schema and references; it can be cancelled) and asks before replacing what you have. Keep exported files as your backup: a version control system or an ordinary backup of the folder where you save them is enough.

## Documentation

| | |
| --- | --- |
| [docs/usage.md](./docs/usage.md) | Using the editor, simulations, costs, scenarios, and challenges |
| [docs/self-hosting.md](./docs/self-hosting.md) | Docker, ports, headers, and configuration |
| [docs/mathematical-models](./docs/mathematical-models/README.md) | Every formula, assumption, and limitation of the engines (and a [one-page reference](./docs/mathematical-models/reference.md)) |
| [docs/known-limitations.md](./docs/known-limitations.md) | What is approximate, estimated, or missing |
| [docs/security.md](./docs/security.md) | Imports, CSP, resource budgets, and the dependency audit |
| [docs/benchmarks](./docs/benchmarks) | Measured performance of the engines and of the web application |
| [docs/adr](./docs/adr/README.md) | Architectural decisions |
| [docs/contributing.md](./docs/contributing.md) | Adding components, templates, and challenges; changing an engine |
| [CHANGELOG.md](./CHANGELOG.md) | What changed |

## Roadmap

- [x] Architecture editor and extensible component registry
- [x] Initial eight simulatable components
- [x] Analytical simulation engine
- [x] Discrete-event simulation engine
- [x] Hybrid simulation and live interventions
- [x] Observability and reproducible comparative experiments
- [x] Cost estimation and architecture Advisor
- [x] C4 context and container views
- [x] SLO-based challenges and contextual educational content
- [ ] Video segments for the Academy
- [ ] Expanded component catalog and benchmark calibration

## Accuracy and limitations

ScaleLab is intended as an educational modeling tool, not a replacement for production load testing or capacity planning based on measured infrastructure performance.

Simulation results depend on workload assumptions, resource profiles, mathematical approximations, and calibration. Cost estimates depend on catalog versions, regions, pricing assumptions, and user-defined values.

Known limitations of the engines, in short (all of them are in [docs/known-limitations.md](./docs/known-limitations.md) and [docs/mathematical-models](./docs/mathematical-models/README.md)):

- The analytical engine is a steady-state model at the peak of the load (Poisson arrivals, exponential service times).
- Percentiles exist only when every request was simulated from start to end; a hybrid run has averages for what is fluid, and says so.
- A cache added during a run in the fluid part warms up linearly, and a component that turns discrete during a run starts from the expected load of the last fluid step.
- The AWS price list has one price per resource: no cheaper tiers or free allowances.
- The C4 views stop at the containers level.

The one-million-RPS objective refers to simulated traffic, not actual network traffic generated by the application. It is a design target, not a verified benchmark.

## Project status

ScaleLab is a release candidate of version 1.0, a local-first application with no backend. Benchmarks are measured and kept with the method that produced them in [docs/benchmarks](./docs/benchmarks); the one-million-RPS target is reached only as modeled traffic, as described above.

---

## License

ScaleLab is source-available software licensed under the
ScaleLab Educational Use License (SEUL) v1.0.

Free for learning, research, and educational experimentation.
Commercial use, productization, and competing services,
including those based on forks, are prohibited without
prior written authorization.

In short, as the license describes (the license is what counts; this is only a summary):

- **Allowed:** read and study the source, download, clone and run it **for educational purposes**, modify it for personal learning, academic research and experimentation, keep forks for educational purposes only, and submit contributions to the project.
- **Not allowed without prior written authorization:** selling, renting or commercially exploiting it; using it, or anything derived from it, as a product or a service; offering it as a hosted service or SaaS, free or paid; including it in another product; monetizing access to it; distributing modified versions outside educational purposes; removing the notices of copyright, attribution or license.
- Forks and copies keep this license and the original copyright notice, acknowledge ScaleLab and its author, and say they are unofficial modifications.

See [LICENSE](./LICENSE) for the exact terms.

---

**ScaleLab** — Design systems. Simulate scale. Understand trade-offs.
