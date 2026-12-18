import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import type { AcceptedIntervention } from "../../simulation";
import { TimelineControls } from "./TimelineControls";

const interventions: readonly AcceptedIntervention[] = [
  {
    id: "i1",
    effectiveFromMs: 2000,
    intervention: {
      id: "i1",
      atVirtualTimeMs: 2000,
      action: { kind: "fail-node", nodeId: "api" },
    } as never,
  },
  {
    id: "i2",
    effectiveFromMs: 5500,
    intervention: {
      id: "i2",
      atVirtualTimeMs: 5500,
      action: { kind: "scale-node-replicas", nodeId: "api", replicas: 4 },
    } as never,
  },
];

function setup(
  overrides: Partial<Parameters<typeof TimelineControls>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  renderWithLocale(
    <TimelineControls
      timeMs={3000}
      durationMs={10_000}
      interventions={interventions}
      nameOfNode={(id) => id.toUpperCase()}
      {...overrides}
    />,
    locale,
  );
}

describe("timeline controls", () => {
  it("report the progress in virtual seconds and list the interventions in order", () => {
    setup();
    const bar = screen.getByRole("progressbar", { name: "Progress of the simulation" });
    expect(bar.getAttribute("aria-valuetext")).toBe("3 s of 10 s of virtual time");
    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["API failed at 2 s", "API scaled to 4 replicas at 5.5 s"]);
  });

  it("say so when there are no interventions, in Brazilian Portuguese", () => {
    setup({ interventions: [] }, "pt-BR");
    expect(screen.getByText("Nenhuma intervenção ainda.")).toBeTruthy();
  });
});
