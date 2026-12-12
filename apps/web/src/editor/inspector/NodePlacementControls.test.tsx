import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { NodePlacementControls, type TargetOption } from "./NodePlacementControls";

const targets: readonly TargetOption[] = [
  { id: "db", name: "Database", inputs: [{ id: "queries", name: "Queries", kind: "SQL query" }] },
  {
    id: "cache",
    name: "Cache",
    inputs: [{ id: "lookups", name: "Lookups", kind: "cache lookup" }],
  },
];

function setup(
  overrides: Partial<Parameters<typeof NodePlacementControls>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const onConnect = vi.fn<(source: string, target: string, port: string) => string | null>(
    () => null,
  );
  const onSetHost = vi.fn();
  renderWithLocale(
    <NodePlacementControls
      outputs={[
        { id: "queries", name: "Queries", kind: "SQL query" },
        { id: "cache-lookups", name: "Cache lookups", kind: "cache lookup" },
      ]}
      targets={targets}
      hosts={[{ id: "server", name: "Server 1" }]}
      currentHostId={null}
      onSetHost={onSetHost}
      onConnect={onConnect}
      {...overrides}
    />,
    locale,
  );
  return { onConnect, onSetHost };
}

describe("connecting and placing without dragging", () => {
  it("connects the chosen output port to the chosen port of the chosen component", () => {
    const { onConnect } = setup();
    fireEvent.change(screen.getByRole("combobox", { name: "Connect from" }), {
      target: { value: "cache-lookups" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "To component" }), {
      target: { value: "cache" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(onConnect).toHaveBeenCalledWith("cache-lookups", "cache", "lookups");
    expect(screen.getByRole("status").textContent).toBe("Connected to Cache.");
  });

  it("offers the first choice of each list as it stands", () => {
    const { onConnect } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(onConnect).toHaveBeenCalledWith("queries", "db", "queries");
  });

  it("says why a connection was refused, as an alert", () => {
    setup({
      onConnect: () => "A SQL query cannot go to a cache.",
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(screen.getByRole("alert").textContent).toBe("A SQL query cannot go to a cache.");
  });

  it("places the component on a server, and takes it off", () => {
    const { onSetHost } = setup();
    fireEvent.change(screen.getByRole("combobox", { name: "Runs on" }), {
      target: { value: "server" },
    });
    expect(onSetHost).toHaveBeenLastCalledWith("server");
    fireEvent.change(screen.getByRole("combobox", { name: "Runs on" }), { target: { value: "" } });
    expect(onSetHost).toHaveBeenLastCalledWith(null);
  });

  it("shows no choice of server for a component that is itself a server", () => {
    setup({ hosts: [] });
    expect(screen.queryByRole("combobox", { name: "Runs on" })).toBeNull();
  });

  it("says so when there is nothing to connect from or to", () => {
    setup({ outputs: [] });
    expect(screen.getByText("This component has no output port to connect from.")).toBeTruthy();
  });

  it("says so when there is no other component to connect to", () => {
    setup({ targets: [] });
    expect(screen.getByText(/no other component with an input port/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByRole("combobox", { name: "Conectar a partir de" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Roda em" })).toBeTruthy();
  });
});
