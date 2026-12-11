# ScaleLab

**An interactive laboratory for system design, software architecture, and scalability.**

*Don't just design systems. Experiment with them.*

![Status](https://img.shields.io/badge/status-in%20development-orange)
![Focus](https://img.shields.io/badge/focus-system%20design-blue)
[![License: SEUL v1.0](https://img.shields.io/badge/License-SEUL%20v1.0-blue.svg)](./LICENSE)

## Overview

ScaleLab is an educational system design simulator designed to bridge the gap between architectural diagrams and the dynamic behavior of distributed systems.

Instead of drawing static diagrams, users can build architectures on an interactive canvas, simulate workloads, identify bottlenecks, introduce failures, and evaluate the performance and cost of architectural decisions.

From a personal computer hosting an application and a database to a distributed cloud architecture handling a modeled workload of one million requests per second, ScaleLab aims to make system behavior observable, measurable, and understandable.

## Core capabilities

The following capabilities describe the planned product, not a claim of completed implementation.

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

The initial challenge catalog is planned to include a self-hosted blog, a URL shortener, a task API, and a Black Friday traffic scenario.

## Roadmap

- [ ] Architecture editor and extensible component registry
- [ ] Initial eight simulatable components
- [ ] Analytical simulation engine
- [ ] Discrete-event simulation engine
- [ ] Hybrid simulation and live interventions
- [ ] Observability and reproducible comparative experiments
- [ ] Cost estimation and architecture Advisor
- [ ] C4 context and container views
- [ ] SLO-based challenges and educational content
- [ ] Expanded component catalog and benchmark calibration

## Accuracy and limitations

ScaleLab is intended as an educational modeling tool, not a replacement for production load testing or capacity planning based on measured infrastructure performance.

Simulation results depend on workload assumptions, resource profiles, mathematical approximations, and calibration. Cost estimates depend on catalog versions, regions, pricing assumptions, and user-defined values.

The one-million-RPS objective refers to simulated traffic, not actual network traffic generated by the application. It is a design target, not a verified benchmark.

## Project status

ScaleLab is in development. The architecture, features, and roadmap described here represent the planned direction of the project.

Installation instructions, verified benchmarks, contribution guidelines, and licensing information will be added as the implementation and project policies are established.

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
