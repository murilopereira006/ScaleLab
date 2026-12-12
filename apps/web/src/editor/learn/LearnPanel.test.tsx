import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import {
  LearnPanel,
  type ChallengeResultView,
  type ChallengeView,
  type TemplateView,
} from "./LearnPanel";

const templates: readonly TemplateView[] = [
  { id: "a", title: "Simple monolith", summary: "One server.", goals: ["Find the bottleneck"] },
];
const challenge: ChallengeView = {
  id: "blog",
  title: "Home blog",
  story: "Your blog goes viral.",
  objectives: [{ id: "p95", label: "95th percentile latency up to 500 ms" }],
  budget: "Cost for the month: at most $160.00",
  hints: ["First hint", "Second hint"],
};

function setup(
  overrides: Partial<Parameters<typeof LearnPanel>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const handlers = {
    onStartTemplate: vi.fn(),
    onSelectChallenge: vi.fn(),
    onStartChallenge: vi.fn(),
    onCheck: vi.fn(),
    onConfirmHeavy: vi.fn(),
    onCancel: vi.fn(),
  };
  renderWithLocale(
    <LearnPanel
      templates={templates}
      challenges={[
        { id: "blog", title: "Home blog" },
        { id: "short", title: "URL shortener" },
      ]}
      selected={challenge}
      result={null}
      {...handlers}
      {...overrides}
    />,
    locale,
  );
  return handlers;
}

describe("learn panel", () => {
  it("starts a template and a challenge, and picks which challenge to read", () => {
    const { onStartTemplate, onStartChallenge, onSelectChallenge } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Start from Simple monolith" }));
    expect(onStartTemplate).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "Start this challenge" }));
    expect(onStartChallenge).toHaveBeenCalledWith("blog");
    fireEvent.click(screen.getByRole("radio", { name: "URL shortener" }));
    expect(onSelectChallenge).toHaveBeenCalledWith("short");
  });

  it("writes the goals and the budget of the challenge", () => {
    setup();
    expect(screen.getByText("95th percentile latency up to 500 ms")).toBeTruthy();
    expect(screen.getByText("Cost for the month: at most $160.00")).toBeTruthy();
  });

  it("shows the hints one at a time, gentlest first", () => {
    setup();
    expect(screen.queryByRole("list", { name: "Hints" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show a hint" }));
    expect(screen.getByText("First hint")).toBeTruthy();
    expect(screen.queryByText("Second hint")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show a hint" }));
    expect(screen.getByText("Second hint")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show a hint" }).hasAttribute("disabled")).toBe(true);
  });

  it("checks the solution, and cannot while a check is running", () => {
    const { onCheck } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Check my solution" }));
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it("disables the check while it runs", () => {
    setup({ result: { kind: "running" } });
    expect(screen.getByRole("button", { name: "Check my solution" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("status").textContent).toContain("Simulating every request");
  });

  it("says what was measured, with a mark and a word for each goal, and the verdict", () => {
    const result: ChallengeResultView = {
      kind: "judged",
      verdict: "failed",
      isStale: true,
      rows: [
        { id: "p95", label: "Latency", measured: "1,353 ms", status: "violated" },
        { id: "budget", label: "Budget", measured: null, status: "unknown" },
      ],
    };
    setup({ result });
    const region = screen.getByRole("region", { name: "Result of the check" });
    expect(within(region).getByText("Not yet: something falls short.")).toBeTruthy();
    expect(within(region).getByText(/Latency: 1,353 ms/).textContent).toContain("not met");
    expect(within(region).getByText(/Budget: not measured/).textContent).toContain("unknown");
    expect(within(region).getByText(/changed after this check/)).toBeTruthy();
  });

  it("warns before a heavy check and runs it only when the user says so", () => {
    const { onConfirmHeavy } = setup({
      result: { kind: "heavy", requests: "250,000", events: "1,250,000" },
    });
    expect(screen.getByRole("alert").textContent).toContain("250,000 requests");
    expect(screen.getByRole("alert").textContent).toContain("Nothing is judged by a lighter run");
    fireEvent.click(screen.getByRole("button", { name: "Run the check anyway" }));
    expect(onConfirmHeavy).toHaveBeenCalledTimes(1);
  });

  it("says a check that is too large was not run, and which limit it passes", () => {
    setup({
      result: {
        kind: "refused",
        requests: "9,000,000",
        events: "40,000,000",
        limits: ["requests"],
      },
    });
    expect(screen.getByRole("alert").textContent).toContain("too large");
    expect(screen.getByRole("alert").textContent).toContain("over the limit of requests");
  });

  it("says a check stopped by a limit has no result and approves nothing", () => {
    setup({ result: { kind: "incomplete", message: "Too many events." } });
    expect(screen.getByRole("alert").textContent).toContain("approves nothing");
  });

  it("can cancel a check that is running", () => {
    const { onCancel } = setup({ result: { kind: "running" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel the check" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("says a cancelled check judged nothing", () => {
    setup({ result: { kind: "cancelled" } });
    expect(screen.getByRole("status").textContent).toContain("nothing was judged");
  });

  it("explains that a project with another load cannot be judged", () => {
    setup({ result: { kind: "load-changed", what: ["the workload", "the seed"] } });
    expect(screen.getByRole("alert").textContent).toContain("the workload, the seed");
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByRole("button", { name: "Conferir minha solução" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Começar este desafio" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Modelos" })).toBeTruthy();
  });
});
