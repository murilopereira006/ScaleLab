import { portIdSchema } from "@scalelab/domain";
import { ReactFlowProvider } from "@xyflow/react";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { ComponentNode } from "./ComponentNode";
import { HostNode } from "./HostNode";

describe("nodes in Portuguese", () => {
  it("translates the component, its category and its ports", () => {
    renderWithLocale(
      <ReactFlowProvider>
        <ComponentNode
          isSelected={false}
          data={{
            name: "Meu cache",
            componentType: "load-balancer",
            typeLabel: "Load balancer",
            category: "networking",
            isSimulatable: false,
            ports: [
              {
                id: portIdSchema.parse("requests"),
                name: "Requests",
                direction: "input",
                kind: "request",
              },
              {
                id: portIdSchema.parse("balanced-requests"),
                name: "Balanced requests",
                direction: "output",
                kind: "request",
              },
            ],
          }}
        />
      </ReactFlowProvider>,
      "pt-BR",
    );

    expect(screen.getByRole("article", { name: "Meu cache, Balanceador de carga" })).toBeDefined();
    expect(screen.getByText("Balanceador de carga · Rede")).toBeDefined();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toContain(
      "Requisições balanceadas (requisição)",
    );
    expect(screen.getByText("Ainda não simulável")).toBeDefined();
  });

  it("falls back to the catalog text for a component without translation", () => {
    renderWithLocale(
      <ReactFlowProvider>
        <ComponentNode
          isSelected={false}
          data={{
            name: "X",
            componentType: "future-component",
            typeLabel: "Future component",
            category: "compute",
            isSimulatable: true,
            ports: [],
          }}
        />
      </ReactFlowProvider>,
      "pt-BR",
    );

    expect(screen.getByRole("article", { name: "X, Future component" })).toBeDefined();
  });

  it("uses the Portuguese plural for nested components", () => {
    renderWithLocale(
      <HostNode
        isSelected={false}
        data={{
          name: "Servidor",
          componentType: "physical-server",
          typeLabel: "Physical server",
          nestedCount: 1,
        }}
      />,
      "pt-BR",
    );

    expect(screen.getByRole("region", { name: /1 componente aninhado/ })).toBeDefined();
  });
});
