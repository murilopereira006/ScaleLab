import { createMvpComponentRegistry } from "@scalelab/component-catalog";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { ComponentDocs } from "./ComponentDocs";
import { DOCUMENTED_COMPONENT_TYPES, factsOf } from "./component-docs";

describe("what the settings of a component add up to", () => {
  it("counts the cores of a server or a worker", () => {
    expect(factsOf("application-server", { replicas: 3, coresPerReplica: 2 })).toEqual([
      { key: "docs.fact.cores", values: { replicas: 3, cores: 2, total: 6 } },
    ]);
    expect(factsOf("worker", { replicas: 2, coresPerReplica: 1 })[0]?.values).toMatchObject({
      total: 2,
    });
  });

  it("says how many items a cache holds and which share of the keys that is", () => {
    const facts = factsOf("cache", {
      memoryBytes: 1024 * 1024,
      itemSizeBytes: 1024,
      keyspaceSize: 4096,
    });
    expect(facts.map((fact) => fact.values)).toEqual([{ items: 1024 }, { share: 0.25 }]);
  });

  it("never says a cache holds more than all the keys", () => {
    const facts = factsOf("cache", { memoryBytes: 1e12, itemSizeBytes: 1, keyspaceSize: 10 });
    expect(facts[1]?.values["share"]).toBe(1);
  });

  it("relates the connections of a database to its cores", () => {
    expect(factsOf("sql-database", { maxConnections: 100, cpuCores: 4 })[0]?.values).toEqual({
      connections: 100,
      cores: 4,
      perCore: 25,
    });
  });

  it("gives the machine of a physical server", () => {
    expect(
      factsOf("physical-server", { cpuCores: 8, memoryBytes: 16 * 1024 ** 3 })[0]?.values,
    ).toEqual({ cores: 8, memoryGib: 16 });
  });

  it("says nothing it cannot work out", () => {
    expect(factsOf("application-server", {})).toEqual([]);
    expect(factsOf("cache", { memoryBytes: 1, itemSizeBytes: 0 })).toEqual([]);
    expect(factsOf("load-balancer", { strategy: "round-robin" })).toEqual([]);
    expect(factsOf("unknown", { replicas: 1 })).toEqual([]);
  });
});

describe("documentation of a component", () => {
  it("covers every component the catalog has", () => {
    const types = createMvpComponentRegistry()
      .list()
      .map((definition) => definition.type as string)
      .sort();
    expect([...DOCUMENTED_COMPONENT_TYPES].sort()).toEqual(types);
  });

  for (const locale of ["en", "pt-BR"] as const) {
    it(`has how, formulas and limits for every type (${locale})`, () => {
      for (const type of DOCUMENTED_COMPONENT_TYPES) {
        const { unmount } = renderWithLocale(
          <ComponentDocs componentType={type} config={{}} />,
          locale,
        );
        const details = document.querySelector("details");
        expect(details?.textContent.length ?? 0).toBeGreaterThan(100);
        // A message that was not found would be shown as its own key.
        expect(details?.textContent).not.toContain("docs.");
        unmount();
      }
    });
  }

  it("is closed until it is asked for, and shows the formulas and the facts of the settings", () => {
    renderWithLocale(
      <ComponentDocs
        componentType="application-server"
        config={{ replicas: 2, coresPerReplica: 4 }}
      />,
      "en",
    );
    const details = document.querySelector("details");
    expect(details?.open).toBe(false);
    fireEvent.click(screen.getByText("How this component is modeled"));
    expect(screen.getByText("2 replicas x 4 cores = 8 cores in all.")).toBeTruthy();
    expect(screen.getByText(/utilization = sum\(rate x CPU ms\)/)).toBeTruthy();
    expect(screen.getByText(/What the model leaves out/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(
      <ComponentDocs
        componentType="cache"
        config={{ memoryBytes: 2048, itemSizeBytes: 1024, keyspaceSize: 4 }}
      />,
      "pt-BR",
    );
    expect(screen.getByText("Como este componente é modelado")).toBeTruthy();
    expect(screen.getByText("A memória comporta 2 itens.")).toBeTruthy();
    expect(screen.getByText(/Isso é 50% das chaves/)).toBeTruthy();
  });

  it("shows nothing for a component it has no text for", () => {
    renderWithLocale(<ComponentDocs componentType="mystery" config={{}} />, "en");
    expect(document.querySelector("details")).toBeNull();
  });
});
