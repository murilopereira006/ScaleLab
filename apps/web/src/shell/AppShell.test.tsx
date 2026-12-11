import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppShell } from "./AppShell";

describe("AppShell", () => {
  it("exposes the application name in the banner", () => {
    render(<AppShell />);

    const banner = screen.getByRole("banner");

    expect(banner.textContent).toContain("ScaleLab");
  });

  it("renders the canvas as the single main landmark", () => {
    render(<AppShell />);

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main", { name: "Architecture canvas" })).toBeDefined();
  });

  it("renders the palette and inspector as named complementary regions", () => {
    render(<AppShell />);

    expect(screen.getByRole("complementary", { name: "Component palette" })).toBeDefined();
    expect(screen.getByRole("complementary", { name: "Inspector" })).toBeDefined();
  });

  it("renders the bottom analysis panel as a named region", () => {
    render(<AppShell />);

    expect(screen.getByRole("region", { name: "Analysis panel" })).toBeDefined();
  });
});
