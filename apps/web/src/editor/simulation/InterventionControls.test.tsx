import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { InterventionControls } from "./InterventionControls";
import {
  buildIntervention,
  addedNodes,
  downNodeIds,
  freeCachePoints,
  failableNodes,
  scalableNodes,
  type ControlNode,
} from "./intervention-controls";

const nodes: readonly ControlNode[] = [
  { id: "clients", name: "Clients", kind: "traffic-generator", replicas: null },
  { id: "api", name: "API", kind: "application-server", replicas: 2 },
  { id: "db", name: "Database", kind: "sql-database", replicas: null },
  { id: "jobs", name: "Jobs", kind: "worker", replicas: 1 },
];

function accepted(action: object, id: string, effectiveFromMs = 0) {
  return {
    id,
    effectiveFromMs,
    intervention: buildIntervention(id, effectiveFromMs, action as never),
  };
}

function setup(
  overrides: Partial<Parameters<typeof InterventionControls>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const onIntervene = vi.fn();
  const onAddCache = vi.fn();
  renderWithLocale(
    <InterventionControls
      nodes={nodes}
      accepted={[]}
      rejected={[]}
      enabled
      onIntervene={onIntervene}
      nameOfNode={(id) => nodes.find((node) => node.id === id)?.name ?? id}
      cachePoints={[{ afterNodeId: "api", beforeNodeId: "db" }]}
      cacheDefaults={{ memoryMegabytes: 64, keyspaceSize: 1000, ttlSeconds: null }}
      onAddCache={onAddCache}
      {...overrides}
    />,
    locale,
  );
  return Object.assign(onIntervene, { addCache: onAddCache });
}

describe("which nodes the live controls offer", () => {
  it("never offer to take down the traffic generator, and scale only servers and workers", () => {
    expect(failableNodes(nodes).map((node) => node.id)).toEqual(["api", "db", "jobs"]);
    expect(scalableNodes(nodes).map((node) => node.id)).toEqual(["api", "jobs"]);
  });

  it("know which nodes are down from what the run accepted, in order", () => {
    expect(
      downNodeIds([
        accepted({ kind: "fail-node", nodeId: "db" }, "a"),
        accepted({ kind: "fail-node", nodeId: "api" }, "b"),
        accepted({ kind: "recover-node", nodeId: "db" }, "c"),
      ]),
    ).toEqual(["api"]);
  });
});

describe("caches added during the run", () => {
  const cache = accepted(
    {
      kind: "add-cache",
      nodeId: "live-cache-1",
      name: "Cache added live",
      afterNodeId: "api",
      beforeNodeId: "db",
      cpuTimeMs: 0.1,
      keyspaceSize: 10,
      zipfExponent: 1,
      itemSizeBytes: 1,
      memoryBytes: 10,
      ttlMs: null,
    },
    "c",
  );

  it("become components the controls can act on", () => {
    expect(addedNodes([cache, accepted({ kind: "fail-node", nodeId: "db" }, "f")])).toEqual([
      { id: "live-cache-1", name: "Cache added live", kind: "cache", replicas: null },
    ]);
  });

  it("use up the place they were added to", () => {
    const points = [
      { afterNodeId: "api", beforeNodeId: "db" },
      { afterNodeId: "api", beforeNodeId: "jobs" },
    ];
    expect(freeCachePoints(points, [cache])).toEqual([
      { afterNodeId: "api", beforeNodeId: "jobs" },
    ]);
    expect(freeCachePoints(points, [])).toEqual(points);
  });
});

describe("live intervention controls", () => {
  it("take down the chosen component", () => {
    const onIntervene = setup();
    fireEvent.change(screen.getByRole("combobox", { name: "Component to take down" }), {
      target: { value: "db" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Take down" }));
    expect(onIntervene).toHaveBeenCalledWith({ kind: "fail-node", nodeId: "db" });
  });

  it("only offer to bring back what is down", () => {
    const onIntervene = setup({ accepted: [accepted({ kind: "fail-node", nodeId: "db" }, "a")] });
    const bringBack = screen.getByRole("button", { name: "Bring back" });
    expect((bringBack as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(bringBack);
    expect(onIntervene).toHaveBeenCalledWith({ kind: "recover-node", nodeId: "db" });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Take down" }).disabled).toBe(
      false,
    );
  });

  it("have nothing to bring back when nothing is down", () => {
    setup();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Bring back" }).disabled).toBe(
      true,
    );
  });

  it("scale an application server or a worker to the replicas asked, and say the limit", () => {
    const onIntervene = setup();
    const scaleOptions = screen
      .getByRole("combobox", { name: "Component to scale" })
      .querySelectorAll("option");
    expect([...scaleOptions].map((option) => option.textContent)).toEqual(["API", "Jobs"]);
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: "Replicas" }).value).toBe("2");

    fireEvent.change(screen.getByRole("spinbutton", { name: "Replicas" }), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Scale" }));
    expect(onIntervene).toHaveBeenCalledWith({
      kind: "scale-node-replicas",
      nodeId: "api",
      replicas: 5,
    });
    expect(
      screen.getByText("Only application servers and workers have replicas to scale."),
    ).toBeTruthy();
  });

  it("refuse replicas that are not a positive whole number", () => {
    const onIntervene = setup();
    const scale = screen.getByRole<HTMLButtonElement>("button", { name: "Scale" });
    for (const value of ["0", "2.5", "-1"]) {
      fireEvent.change(screen.getByRole("spinbutton", { name: "Replicas" }), { target: { value } });
      expect(scale.disabled).toBe(true);
    }
    expect(onIntervene).not.toHaveBeenCalled();
  });

  it("are disabled while no run is going on, and show what the run refused", () => {
    setup({
      enabled: false,
      rejected: [{ kind: "execution", message: "There is no run to change.", issues: [] }],
    });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Take down" }).disabled).toBe(
      true,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Scale" }).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("There is no run to change.");
  });

  it("add a cache in front of the chosen component, with the memory, keys and lifetime typed", () => {
    const { addCache } = setup();
    expect(
      screen.getByRole("option", { name: "In front of Database, called by API" }),
    ).toBeTruthy();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Memory (MB)" }), {
      target: { value: "128" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Distinct keys" }), {
      target: { value: "5000" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Item lifetime (s)" }), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add the cache" }));

    expect(addCache).toHaveBeenCalledWith(
      { afterNodeId: "api", beforeNodeId: "db" },
      { memoryMegabytes: 128, keyspaceSize: 5000, ttlSeconds: 60 },
    );
    expect(screen.getByText(/starts empty and fills as requests miss it/)).toBeTruthy();
  });

  it("refuse a cache with no memory or a fraction of a key, and say when there is no place", () => {
    const { addCache } = setup();
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Add the cache" });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Memory (MB)" }), {
      target: { value: "0" },
    });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Memory (MB)" }), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Distinct keys" }), {
      target: { value: "2.5" },
    });
    expect(button.disabled).toBe(true);
    expect(addCache).not.toHaveBeenCalled();
  });

  it("says there is no place for a cache when the list is empty", () => {
    setup({ cachePoints: [] });
    expect(
      screen.getByText(/No request class calls a component a cache could stand in front of/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add the cache" })).toBeNull();
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByRole("heading", { name: "Alterar a execução" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Derrubar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Escalar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Adicionar o cache" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Memória (MB)" })).toBeTruthy();
  });
});
