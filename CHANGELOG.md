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
