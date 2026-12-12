import {
  DEFAULT_COST_ASSUMPTIONS,
  ValidationError,
  componentTypeIdSchema,
  portIdSchema,
} from "@scalelab/domain";
import fc from "fast-check";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { ComponentRegistry, defineNodeDefinition } from "../component-registry";
import { createEmptyProjectDraft, projectDraftSchema, type ProjectDraft } from "../project-draft";
import { exportProjectFile, createProjectFile } from "./export-project-file";
import { importProjectFile } from "./import-project-file";
import { PROJECT_FILE_LIMITS } from "./project-file-limits";
import { validateProjectDraft } from "./validate-project-draft";

function createRegistry(): ComponentRegistry {
  const registry = new ComponentRegistry();
  const define = (type: string, category: "traffic" | "compute", direction: "input" | "output") =>
    defineNodeDefinition({
      type: componentTypeIdSchema.parse(type),
      displayName: type,
      description: type,
      category,
      ports: [{ id: portIdSchema.parse("p"), name: "p", direction, kind: "request" }],
      configSchema: z.object({ replicas: z.number().int().positive().optional() }),
      defaultConfig: {},
      isSimulatable: false,
    });
  registry.register(define("client", "traffic", "output"));
  registry.register(define("service", "compute", "input"));
  return registry;
}
const registry = createRegistry();

function createCompleteDraft(): ProjectDraft {
  return projectDraftSchema.parse({
    name: "Round trip",
    architecture: {
      name: "Round trip",
      nodes: [
        { id: "client", componentType: "client", name: "Client", config: {} },
        { id: "api", componentType: "service", name: "API", config: { replicas: 2 } },
      ],
      edges: [
        {
          id: "e1",
          sourceNodeId: "client",
          sourcePortId: "p",
          targetNodeId: "api",
          targetPortId: "p",
          connection: {
            protocol: "grpc",
            latencyMs: 3,
            timeoutMs: 400,
            maxRetries: 2,
            retryBackoff: "exponential",
            retryBackoffBaseMs: 20,
            retryJitterRatio: 0.25,
            propagateDeadline: true,
          },
        },
      ],
      systems: [{ id: "shop", name: "Shop" }],
    },
    requestClasses: [
      {
        id: "read",
        name: "Read",
        clientTimeoutMs: 1000,
        steps: [{ nodeId: "api", cpuTimeMs: 5, diskIops: 1, connectionHoldTimeMs: 2 }],
      },
    ],
    workload: {
      profile: {
        kind: "spike",
        baseRequestsPerSecond: 50,
        peakRequestsPerSecond: 500,
        spikeStartMs: 1000,
        spikeDurationMs: 2000,
      },
      durationMs: 10_000,
      classMix: [{ requestClassId: "read", weight: 2 }],
      arrivalModel: "poisson",
    },
    seed: 123,
    interventions: [
      { id: "fail", atVirtualTimeMs: 5000, action: { kind: "fail-node", nodeId: "api" } },
    ],
    layout: { nodePositions: { client: { x: 0, y: 0 }, api: { x: 320.5, y: 64 } } },
  });
}

const savedAt = new Date("2026-12-11T10:00:00.000Z");

describe("export and import", () => {
  it("round-trips a project without loss", () => {
    const draft = createCompleteDraft();

    const text = exportProjectFile(draft, registry, savedAt);

    expect(importProjectFile(text, registry)).toEqual(draft);
  });

  it("round-trips the scenarios, the objectives and the cost settings kept with the project", () => {
    const base = createCompleteDraft();
    const empty = createEmptyProjectDraft("Unfinished");
    const unfinishedCopy = {
      name: empty.name,
      architecture: empty.architecture,
      requestClasses: empty.requestClasses,
      workload: empty.workload,
      seed: 1,
      interventions: empty.interventions,
      layout: empty.layout,
    };
    const draft: ProjectDraft = {
      ...base,
      scenarios: [
        {
          id: "s1",
          name: "Baseline",
          project: {
            name: base.name,
            architecture: base.architecture,
            requestClasses: base.requestClasses,
            workload: base.workload,
            seed: 9,
            interventions: [],
            layout: base.layout,
          },
        },
        // A copy that is not complete is kept as it is.
        {
          id: "s2",
          name: "Unfinished",
          project: unfinishedCopy,
        },
      ],
      slos: [{ kind: "objective", id: "p95", name: "Fast", metric: "latency-p95-ms", target: 300 }],
      costSettings: {
        catalogId: "generic",
        region: null,
        assumptions: { ...DEFAULT_COST_ASSUMPTIONS, bytesPerResponse: 2048 },
      },
    };

    const text = exportProjectFile(draft, registry, savedAt);

    expect(importProjectFile(text, registry)).toEqual(draft);
    expect(JSON.parse(text)).toMatchObject({
      scenarios: [{ name: "Baseline" }, { name: "Unfinished" }],
      slos: [{ id: "p95" }],
      costSettings: { catalogId: "generic" },
    });
  });

  it("reads a file written before version 4 and gives the project none of them", () => {
    const old = JSON.parse(exportProjectFile(createCompleteDraft(), registry, savedAt)) as Record<
      string,
      unknown
    >;
    const { scenarios, slos, costSettings, ...rest } = old;
    expect([scenarios, slos, costSettings]).toEqual([[], [], null]);

    const draft = importProjectFile(JSON.stringify({ ...rest, schemaVersion: 3 }), registry);

    expect(draft.scenarios).toEqual([]);
    expect(draft.slos).toEqual([]);
    expect(draft.costSettings).toBeNull();
    expect(draft.architecture).toEqual(createCompleteDraft().architecture);
  });

  it("reads a project saved in the browser before it could keep them", () => {
    const { scenarios, slos, costSettings, ...saved } = createCompleteDraft();
    expect([scenarios, slos, costSettings]).toEqual([[], [], null]);

    expect(projectDraftSchema.parse(saved)).toEqual(createCompleteDraft());
  });

  it("refuses a file with more scenarios than it may keep, or a copy with too many components", () => {
    const base = createCompleteDraft();
    const text = JSON.parse(exportProjectFile(base, registry, savedAt)) as Record<string, unknown>;
    const copy = {
      id: "s",
      name: "Big",
      project: {
        name: "Big",
        architecture: {
          name: "Big",
          nodes: Array.from({ length: PROJECT_FILE_LIMITS.maxNodes + 1 }, (_, index) => ({
            id: `n${String(index)}`,
            componentType: "service",
            name: `N${String(index)}`,
            config: {},
          })),
          edges: [],
        },
        requestClasses: [],
        workload: null,
        seed: 1,
        interventions: [],
        layout: { nodePositions: {} },
      },
    };
    expect(() =>
      importProjectFile(JSON.stringify({ ...text, scenarios: [copy] }), registry),
    ).toThrow(ValidationError);
    expect(() =>
      importProjectFile(
        JSON.stringify({ ...text, scenarios: Array.from({ length: 21 }, () => copy) }),
        registry,
      ),
    ).toThrow(ValidationError);
  });

  it("writes a versioned, readable file", () => {
    const projectFile = createProjectFile(createCompleteDraft(), registry, savedAt);

    expect(projectFile.schemaVersion).toBe(4);
    expect(projectFile.project).toEqual({
      name: "Round trip",
      savedAt: "2026-12-11T10:00:00.000Z",
    });
    expect(exportProjectFile(createCompleteDraft(), registry, savedAt)).toContain(
      '\n  "schemaVersion": 4',
    );
  });

  it("refuses to export an incomplete project and lists what is missing", () => {
    const incomplete = { ...createCompleteDraft(), workload: null, requestClasses: [] };

    try {
      exportProjectFile(incomplete, registry, savedAt);
      expect.unreachable("export should have failed");
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const codes = (error as ValidationError).issues.map((issue) => issue.code);
      expect(codes).toContain("NO_REQUEST_CLASS");
      expect(codes).toContain("NO_WORKLOAD");
    }
  });
});

describe("importProjectFile with untrusted input", () => {
  const validText = () => exportProjectFile(createCompleteDraft(), registry, savedAt);
  const mutate = (change: (file: Record<string, unknown>) => void): string => {
    const file = JSON.parse(validText()) as Record<string, unknown>;
    change(file);
    return JSON.stringify(file);
  };

  it("rejects text that is not JSON", () => {
    expect(() => importProjectFile("{not json", registry)).toThrow(/not valid JSON/);
  });

  it("rejects a file above the size limit before parsing it", () => {
    const huge = " ".repeat(PROJECT_FILE_LIMITS.maxFileCharacters + 1);

    expect(() => importProjectFile(huge, registry)).toThrow(/larger than the limit/);
  });

  it("rejects a newer schema version", () => {
    expect(() =>
      importProjectFile(
        mutate((file) => (file["schemaVersion"] = 99)),
        registry,
      ),
    ).toThrow(/newer than the supported version/);
  });

  it("rejects a project that references a component type that does not exist", () => {
    const text = mutate((file) => {
      const scenario = file["scenario"] as { architecture: { nodes: { componentType: string }[] } };
      const [first] = scenario.architecture.nodes;
      if (first !== undefined) {
        first.componentType = "teleporter";
      }
    });

    expect(() => importProjectFile(text, registry)).toThrow(ValidationError);
  });

  it("rejects too many components", () => {
    const text = mutate((file) => {
      const scenario = file["scenario"] as {
        architecture: { nodes: unknown[] };
        interventions: unknown[];
      };
      scenario.interventions = [];
      const [template] = scenario.architecture.nodes;
      scenario.architecture.nodes = Array.from(
        { length: PROJECT_FILE_LIMITS.maxNodes + 1 },
        (_, index) => ({
          ...(template as object),
          id: `n${index}`,
        }),
      );
    });

    expect(() => importProjectFile(text, registry)).toThrow(/more than the limit/);
  });

  it("refuses a __proto__ key in the file, so that it never reaches the project", () => {
    const text = validText().replace('"seed": 123', '"seed": 123, "__proto__": {"polluted": true}');

    expect(() => importProjectFile(text, registry)).toThrow(/key that is not allowed/);

    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("refuses a file nested far deeper than a project is, without overflowing the stack", () => {
    const text = `${"[".repeat(5000)}${"]".repeat(5000)}`;
    expect(() => importProjectFile(text, registry)).toThrow(ValidationError);
  });

  it("refuses a number that is not finite", () => {
    const text = validText().replace('"seed": 123', '"seed": 1e999');
    expect(() => importProjectFile(text, registry)).toThrow(ValidationError);
  });

  it("only ever fails with a ValidationError when a valid file is damaged", () => {
    const keys = fc.constantFrom(
      "project",
      "scenario",
      "layout",
      "schemaVersion",
      "architecture",
      "nodes",
      "seed",
      "name",
      "edges",
      "workload",
    );
    fc.assert(
      fc.property(
        fc.array(keys, { minLength: 1, maxLength: 3 }),
        fc.jsonValue(),
        (path, replacement) => {
          const copy = JSON.parse(validText()) as Record<string, unknown>;
          let cursor: Record<string, unknown> = copy;
          for (const key of path.slice(0, -1)) {
            const inner = cursor[key];
            if (typeof inner !== "object" || inner === null || Array.isArray(inner)) {
              return;
            }
            cursor = inner as Record<string, unknown>;
          }
          const last = path.at(-1);
          if (last !== undefined) {
            cursor[last] = replacement;
          }
          try {
            importProjectFile(JSON.stringify(copy), registry);
          } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
          }
        },
      ),
      { numRuns: 400 },
    );
  });

  it("only ever fails with a ValidationError, whatever JSON it receives", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        try {
          importProjectFile(JSON.stringify(value), registry);
        } catch (error) {
          expect(error).toBeInstanceOf(ValidationError);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("only ever fails with a ValidationError when a valid file is damaged", () => {
    const text = validText();
    fc.assert(
      fc.property(fc.nat({ max: text.length }), fc.string({ maxLength: 5 }), (cut, noise) => {
        try {
          importProjectFile(text.slice(0, cut) + noise + text.slice(cut + 3), registry);
        } catch (error) {
          expect(error).toBeInstanceOf(ValidationError);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("validateProjectDraft", () => {
  it("accepts a complete project", () => {
    expect(validateProjectDraft(createCompleteDraft(), registry)).toEqual([]);
  });

  it("reports a mix that refers to a deleted request class", () => {
    const draft = { ...createCompleteDraft(), requestClasses: [] };

    const codes = validateProjectDraft(draft, registry).map((issue) => issue.code);

    expect(codes).toContain("UNKNOWN_REQUEST_CLASS_IN_MIX");
  });

  it("reports an empty request class without also running path checks on it", () => {
    const draft = createCompleteDraft();
    const emptyClass = {
      ...draft.requestClasses[0],
      steps: [],
    } as ProjectDraft["requestClasses"][number];

    const codes = validateProjectDraft({ ...draft, requestClasses: [emptyClass] }, registry).map(
      (issue) => issue.code,
    );

    expect(codes).toContain("EMPTY_REQUEST_CLASS");
    expect(codes).not.toContain("ENTRY_NOT_REACHABLE");
  });

  it("reports workload rules that span several fields", () => {
    const draft = createCompleteDraft();
    const workload = { ...draft.workload, durationMs: 100 } as NonNullable<
      ProjectDraft["workload"]
    >;

    const codes = validateProjectDraft({ ...draft, workload }, registry).map((issue) => issue.code);

    expect(codes).toContain("INVALID_WORKLOAD");
  });
});
