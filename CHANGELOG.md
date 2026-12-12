# Changelog

All notable changes to ScaleLab are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Development guidelines and sequential development plan.
- TypeScript monorepo based on Bun workspaces.
- Domain model: architecture, host nesting, logical systems, request classes, workload profiles, scenarios with seed and intervention log.
- Versioned project file schema with a migration pipeline.
- Component registry and the eight MVP component definitions.
- Architecture graph and request class path validation.
- Visual editor: React Flow canvas with typed connections, physical server nesting, component palette, schema driven inspector, request class and workload editors, multi selection, duplication and automatic layout.
- Command based undo and redo, local autosave in IndexedDB, project import and export with a validation panel and confirmations for destructive actions.
- Project file schema version 2 (edge connection settings and canvas layout) with a migration from version 1.
- Internationalization: the whole interface in English and Brazilian Portuguese, with the language chosen from the browser and switchable in the header.
- Simulation contracts, seeded random streams, workload arrival models and the cache hit ratio model (`simulation-core`).
- Analytical engine: request class flow, queueing models, host contention, database cost by query type, asynchronous paths and bottleneck detection, with the mathematical models documented in `docs/mathematical-models`.
- Discrete-event simulation engine (`des-engine`): virtual clock and deterministic event queue, request lifecycle along class paths, bounded queues, client and edge timeouts with orphan work and retries, shared host processor sharing, cache hit ratio with cold start, database connection pool and disk, asynchronous message delivery with jobs, failure injection, execution limits and cancellation, validated against the analytical engine.
- Shared graph, call tree, bottleneck and capacity helpers moved to `simulation-core` so both engines use the same definitions.
- MVP components complete: load balancing strategies per replica (round robin, least connections, weighted, health check routing) in both engines, cache TTL and eviction, message queue retention and backpressure, competing consumers, and a simulation model bound to each of the eight components, shown in the palette.
- Load balancer health check settings and per-replica weights are now saved with the project (weights on the connection from the balancer to its target, health check on the balancer) and read by both engines. Project files move to schema version 3, with a migration from versions 1 and 2 that writes the defaults explicitly. The settings form can edit lists of numbers.
- Hybrid engine (`hybrid-engine`): aggregated traffic batches, time step fluid simulation, static mode planner, orchestration of fluid and discrete regions with coupling at the boundaries, snapshots, interventions with replanning, and a hybrid run that is reproducible from its seed and intervention log. Also: weighted request sampling, warm-up, open and closed workloads, intervention log, Monte Carlo experiments and confidence intervals (`simulation-core`); a streaming web worker with pause, speed, intervene and cancel, and a simulation store (`web`).
- Observability and live visualization (section 8): telemetry in `simulation-core` (per node, edge and asynchronous path metrics, latency histograms and percentiles, sampled request traces, synthetic event logs, all labeled as simulated); a simulation panel in the web app with ECharts charts in virtual time, PixiJS request-flow particles (sampled, off under reduced motion), a saturation and queue map that does not depend on color, a trace waterfall, timeline controls, live failure, recovery and scaling controls through the intervention log, a failure and recovery view with a searchable synthetic log, text alternatives of the canvas, and an engine diagnostics panel. See [ADR 0014](docs/adr/0014-observability-and-live-visualization.md).
- A cache can be added during a run (`add-cache` intervention, authorized extension of section 8): new action in the intervention log (project file version unchanged, older files read as before), shared validation, insertion into the request class paths, a cold start in both the discrete and the estimated part of the hybrid engine, helpers in `application` and a control in the simulation tab. See [ADR 0015](docs/adr/0015-add-cache-intervention.md).
- The discrete-event session is reconfigured while it runs instead of restarted (authorized change of the DES and hybrid contracts): scaling and `add-cache` keep queues, calls in progress, caches, deadlines, the clock, the random streams and the pending events, in the pure DES and in the hybrid engine; only a new cache starts empty. Interventions saved in the project file now run from the simulation tab. See [ADR 0016](docs/adr/0016-live-reconfiguration-of-the-discrete-event-session.md) and [known limitations](docs/known-limitations.md).
- Costs, objectives and the advisor (section 9): a versioned pricing catalog (generic, AWS, homelab) and cost models for compute, storage, network, queues and machines of your own, with cost per successful request (`cost-estimator`); service level objectives as composite specifications (`domain`); seven deterministic diagnosis rules and recommendations as graph patches applied through the editor commands (`advisor`); a before and after experiment with the same seed and workload (`application`); and in the web app a cost tab, an advisor tab with a comparison, and a scenario manager. See [ADR 0017](docs/adr/0017-costs-objectives-and-advisor.md).
