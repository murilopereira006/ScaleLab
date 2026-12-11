import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HostNode } from "./HostNode";

describe("HostNode", () => {
  it("states how many components are nested in the server", () => {
    render(
      <HostNode
        data={{
          name: "Server 1",
          componentType: "physical-server",
          typeLabel: "Physical server",
          nestedCount: 2,
        }}
        isSelected={false}
      />,
    );

    expect(screen.getByRole("region", { name: /2 nested components/ })).toBeDefined();
  });

  it("uses the singular for one nested component", () => {
    render(
      <HostNode
        data={{
          name: "Server 1",
          componentType: "physical-server",
          typeLabel: "Physical server",
          nestedCount: 1,
        }}
        isSelected
      />,
    );

    expect(screen.getByText(/1 nested component$/)).toBeDefined();
  });
});
