# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Students learning system design and DevOps on their own. They build an architecture, put load on it, watch where it breaks and fix it. Sessions are long and hands-on: the canvas stays open while they try, fail and try again.

## Product Purpose

ScaleLab is an educational system design simulator. It turns architecture diagrams into systems that behave: requests flow, resources saturate, components fail, and the cost of every decision shows. Success is a learner who can explain why an architecture breaks under load and what fixes it, with the assumptions of every model in plain sight. It is not a tool for sizing real production systems.

## Positioning

The diagram is the simulator. Analytical, discrete-event and hybrid engines run against the same canvas the learner drew, with seeded, reproducible runs, so an experiment can be repeated and compared rather than only illustrated.

## Operating Context

- Desktop browser, long sessions, offline-capable; projects are saved in the browser.
- Workflow: build on the canvas, describe traffic (request classes and workload), run the simulation, read where it saturated, change the architecture, run again.
- Challenge mode: a briefing with a workload, an SLO and a budget; the learner passes by serving requests within the SLO without exceeding the budget. There is no revenue or profit anywhere in the product; money appears only as infrastructure cost.
- Served rate (requests served / offered) is the primary metric, with high (99.9%) and very high (99.99%) targets. Losing few requests is the point of the study.

## Capabilities and Constraints

- Monorepo (bun workspaces): React + React Flow app in apps/web, domain and engines in packages/*, design tokens and Storybook in packages/ui.
- Languages: Portuguese (Brazil) and English.
- Light and dark themes both stay. A motion preference (system, reduced, full) already exists and must be honored by every animation.
- Engineering rules in AGENTS.md and DEVELOPMENT_GUIDELINES.md bind all work (English identifiers, no `any`, no disabled lint rules, tests kept).
- Prices for cost come from a fixed in-repo table of real AWS on-demand prices (us-east-1), updated by hand, never live.

## Brand Commitments

- ScaleLab is its own brand. The edux visual language (pixel corner, 45° step, ordered-dither, module grid, pixel icons, frame-stepped motion) is a source of visual elements only: no edux name, logo or palette is binding in ScaleLab.

## Evidence on Hand

- Real product: the working simulator, its engines, tests and docs in this repository.
- No user testimonials, usage numbers or benchmarks beyond what tests/benchmarks produce; do not invent any.

## Product Principles

1. The canvas is the simulator: state lives on the component, not only in a side panel.
2. Serving requests is the score: show served rate and losses before anything else.
3. One decision at a time, with before → after.
4. Show the model's assumptions; never fake precision.
5. Reveal progressively: what does not matter now does not show.

## Accessibility & Inclusion

Existing axe-core e2e checks and WCAG contrast tests on tokens must keep passing. Every animation respects the reduced-motion preference. State is never carried by color alone (labels and shapes accompany it).
