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

## Getting started

ScaleLab runs in the browser and needs no server or account. The project you edit is kept in your browser (IndexedDB) and can be exported to and imported from a `.scalelab.json` file.

Requirements: [Bun](https://bun.sh) 1.4 or newer and Node.js 22.12 or newer.

```bash
bun install            # install the dependencies of the workspace
bun run dev            # development server with hot reload, on http://localhost:5173
bun run check          # formatting, lint, types and every unit, integration and property test
bun run build          # production build of the web application, in apps/web/dist
bun run preview        # serve the production build locally
E2E_BROWSER_CHANNEL=chrome bun run test:e2e   # end-to-end tests (omit the variable to use Playwright's Chromium)
bun run audit          # audit the dependencies against the npm registry (needs the network)
```

To run it in a container, with nothing else installed than Docker:

```bash
docker compose up --build   # then open http://localhost:8080
```

The image is built on your machine and is not published anywhere. Ports, hardening, and how to serve it behind your own web server are in [docs/self-hosting.md](./docs/self-hosting.md). How to use the editor, the simulations, the Advisor, and the challenges is in [docs/usage.md](./docs/usage.md).

Keyboard shortcuts: press `?` in the editor for the list (undo, redo, duplicate, select all, delete, clear the selection, fit the view).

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

See [LICENSE](./LICENSE) for details.

---

**ScaleLab** — Design systems. Simulate scale. Understand trade-offs.
