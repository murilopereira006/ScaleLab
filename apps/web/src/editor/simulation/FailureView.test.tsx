import type { SyntheticLogEntry } from "@scalelab/simulation-core";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { FailureView } from "./FailureView";

const line = (
  id: number,
  level: SyntheticLogEntry["level"],
  code: string,
  message: string,
  atMs = id * 1000,
): SyntheticLogEntry => ({ id, atMs, level, nodeId: null, code, message, synthetic: true });

const logs = [
  line(1, "info", "node.recovered", "Node db came back."),
  line(2, "warn", "call.rejected", "A call to api ended in error (rejected)."),
  line(3, "error", "node.failed", "Node db went down."),
];

const props = { logs, nameOfNode: (id: string) => id.toUpperCase() };

describe("failure view", () => {
  it("says in words which components are down and which came back", () => {
    renderWithLocale(
      <FailureView
        {...props}
        outages={[
          { nodeId: "api", downFromMs: 4000, upAtMs: null },
          { nodeId: "db", downFromMs: 1000, upAtMs: 3500 },
        ]}
      />,
      "en",
    );
    expect(screen.getByText("API is down since 4 s of virtual time.")).toBeTruthy();
    expect(screen.getByText("DB was down from 1 s to 3.5 s (2.5 s), and is back.")).toBeTruthy();
  });

  it("says so when nothing went down", () => {
    renderWithLocale(<FailureView {...props} outages={[]} />, "en");
    expect(screen.getByText("No component has gone down so far.")).toBeTruthy();
  });

  it("labels the log as synthetic and searches it by level and text", () => {
    renderWithLocale(<FailureView {...props} outages={[]} />, "en");
    expect(screen.getByRole("heading", { name: "Event log (synthetic)" })).toBeTruthy();
    expect(screen.getByText(/not output of a real system/)).toBeTruthy();
    const list = () => screen.getByRole("list", { name: "Event log (synthetic)" });
    expect(list().children).toHaveLength(3);

    fireEvent.change(screen.getByRole("combobox", { name: "Level" }), {
      target: { value: "warn" },
    });
    expect(list().children).toHaveLength(2);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search the log" }), {
      target: { value: "WENT DOWN" },
    });
    expect(list().children).toHaveLength(1);
    expect(list().textContent).toContain("node.failed");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search the log" }), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("No lines match.")).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(
      <FailureView {...props} outages={[{ nodeId: "api", downFromMs: 4000, upAtMs: null }]} />,
      "pt-BR",
    );
    expect(screen.getByText("API está fora do ar desde 4 s de tempo virtual.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Log de eventos (sintético)" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Nível" })).toBeTruthy();
  });
});
