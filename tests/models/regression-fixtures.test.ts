import { ANALYTICAL_ENGINE_INFO, analyzeArchitecture } from "@scalelab/analytical-engine";
import { instantiateTemplate, mapGraphToSimulationInput } from "@scalelab/application";
import { DES_ENGINE_INFO, runDiscreteEventSimulation } from "@scalelab/des-engine";
import { CHALLENGES, FREE_TEMPLATES, startChallenge } from "@scalelab/education";
import { HYBRID_ENGINE_INFO, runHybridSimulation } from "@scalelab/hybrid-engine";
import type { SimulationInput } from "@scalelab/simulation-core";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Results of the engines on reference architectures, kept by version of the engines. The
 * engines are deterministic: the same input and seed give the same numbers, so a change in one of
 * them is a change of the engine. If it is meant, the version of the engine goes up and a new
 * file of results is recorded (`UPDATE_FIXTURES=1 bunx vitest run tests/models/regression`), and
 * the old file stays as the history. If it is not meant, this test is what finds it.
 */
const FOLDER = new URL("./fixtures/regression/", import.meta.url);
const SIGNATURE = [
  `analytical-${ANALYTICAL_ENGINE_INFO.version}`,
  `des-${DES_ENGINE_INFO.version}`,
  `hybrid-${HYBRID_ENGINE_INFO.version}`,
].join("_");
const CURRENT_FILE = new URL(`${SIGNATURE}.json`, FOLDER);

const round = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Number(value.toPrecision(9));

interface Case {
  readonly name: string;
  readonly input: SimulationInput;
}

function cases(): Case[] {
  return [
    ...FREE_TEMPLATES.map((template) => ({
      name: `template ${template.id}`,
      input: mapGraphToSimulationInput(instantiateTemplate(template, "en")),
    })),
    ...CHALLENGES.map((challenge) => ({
      name: `challenge ${challenge.id}`,
      input: mapGraphToSimulationInput(startChallenge(challenge, "en")),
    })),
  ];
}

function measure({ input }: Case) {
  const analysis = analyzeArchitecture(input);
  const discrete = runDiscreteEventSimulation(input);
  const hybrid = runHybridSimulation(input);
  return {
    analytical: {
      bottleneck: analysis.bottleneck?.nodeId ?? null,
      operatingRatePerSecond: round(analysis.operatingRatePerSecond),
      nodes: analysis.nodes.map((node) => ({
        id: node.nodeId,
        status: node.status,
        worstUtilization: round(
          node.resources.find((usage) => usage.resource === node.worstResource)?.utilization,
        ),
      })),
      classes: analysis.classes.map((entry) => ({
        id: entry.requestClassId,
        meanLatencyMs: round(entry.meanLatencyMs),
      })),
    },
    discreteEvent: {
      eventsProcessed: discrete.eventsProcessed,
      classes: discrete.classes.map((entry) => ({
        id: entry.requestClassId,
        arrived: entry.arrived,
        completed: entry.completed,
        meanLatencyMs: round(entry.meanLatencyMs),
        p95LatencyMs: round(entry.p95LatencyMs),
      })),
      nodes: discrete.nodes.map((node) => ({
        id: node.nodeId,
        status: node.status,
        worstUtilization: round(
          node.resources.find((usage) => usage.resource === node.worstResource)?.utilization,
        ),
      })),
    },
    hybrid: {
      classes: hybrid.classes.map((entry) => ({
        id: entry.requestClassId,
        requests: round(entry.requests),
        completed: round(entry.completed),
        meanLatencyMs: round(entry.meanLatencyMs),
      })),
      discreteNodes: hybrid.nodes
        .filter((node) => node.mode === "discrete")
        .map((node) => node.nodeId),
    },
  };
}

function record() {
  return {
    engines: {
      analytical: ANALYTICAL_ENGINE_INFO,
      discreteEvent: DES_ENGINE_INFO,
      hybrid: HYBRID_ENGINE_INFO,
    },
    cases: Object.fromEntries(cases().map((entry) => [entry.name, measure(entry)])),
  };
}

describe("regression fixtures", () => {
  if (process.env["UPDATE_FIXTURES"] === "1") {
    it("records the results of the current engines", () => {
      mkdirSync(FOLDER, { recursive: true });
      writeFileSync(CURRENT_FILE, `${JSON.stringify(record(), null, 2)}\n`);
    }, 300_000);
    return;
  }

  it(`has the results recorded for these versions of the engines (${SIGNATURE})`, () => {
    expect(
      existsSync(CURRENT_FILE),
      `No results are recorded for ${SIGNATURE}. If the engines changed on purpose, run: UPDATE_FIXTURES=1 bunx vitest run tests/models/regression`,
    ).toBe(true);
  });

  it("gets the recorded results again: the engines did not change without a new version", () => {
    if (!existsSync(CURRENT_FILE)) {
      return;
    }
    const recorded: unknown = JSON.parse(readFileSync(CURRENT_FILE, "utf8"));
    const now: unknown = JSON.parse(JSON.stringify(record()));
    expect(
      now,
      `The results changed but the version of the engines is still ${SIGNATURE}. Bump the version of the engine that changed (and the model it changed), then record the new results.`,
    ).toEqual(recorded);
  }, 300_000);

  it("keeps the older results as history, each file saying which versions it is for", () => {
    for (const file of readdirSync(FOLDER).filter((name) => name.endsWith(".json"))) {
      const content = JSON.parse(readFileSync(new URL(file, FOLDER), "utf8")) as {
        engines: {
          analytical: { version: string };
          discreteEvent: { version: string };
          hybrid: { version: string };
        };
      };
      const signature = [
        `analytical-${content.engines.analytical.version}`,
        `des-${content.engines.discreteEvent.version}`,
        `hybrid-${content.engines.hybrid.version}`,
      ].join("_");
      expect(`${signature}.json`).toBe(file);
    }
  });

  it("covers every template and every challenge", () => {
    const names = cases().map((entry) => entry.name);
    expect(names).toHaveLength(FREE_TEMPLATES.length + CHALLENGES.length);
    expect(new Set(names).size).toBe(names.length);
  });
});
