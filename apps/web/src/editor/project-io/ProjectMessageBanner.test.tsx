import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProjectMessageBanner } from "./ProjectMessageBanner";

describe("ProjectMessageBanner", () => {
  it("announces errors as alerts with their details", () => {
    render(
      <ProjectMessageBanner
        message={{ tone: "error", title: "Cannot export", details: ["Add a workload."] }}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("Add a workload.");
  });

  it("limits the number of details and says how many were left out", () => {
    const details = Array.from({ length: 11 }, (_, index) => `Problem ${index + 1}`);
    render(
      <ProjectMessageBanner
        message={{ tone: "error", title: "Many", details }}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getAllByRole("listitem")).toHaveLength(9);
    expect(screen.getByText("…and 3 more.")).toBeDefined();
  });

  it("uses a polite status for information and can be dismissed", () => {
    const onDismiss = vi.fn();
    render(
      <ProjectMessageBanner
        message={{ tone: "info", title: "Imported", details: [] }}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.getByRole("status")).toBeDefined();
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
