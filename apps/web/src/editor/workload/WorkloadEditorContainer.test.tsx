import { createAddRequestClassCommand, createEmptyProjectDraft } from "@scalelab/application";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDocumentStore } from "../state/document-store";
import { WorkloadEditorContainer } from "./WorkloadEditorContainer";

const workloadOf = () => useDocumentStore.getState().draft.workload;

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft() });
});

function createWorkloadWithTwoClasses() {
  const { execute } = useDocumentStore.getState();
  execute(createAddRequestClassCommand());
  execute(createAddRequestClassCommand());
  render(<WorkloadEditorContainer />);
  fireEvent.click(screen.getByRole("button", { name: "Create workload" }));
}

describe("WorkloadEditorContainer", () => {
  it("offers to create a workload when there is none", () => {
    render(<WorkloadEditorContainer />);

    expect(screen.getByRole("button", { name: "Create workload" })).toBeDefined();
    expect(workloadOf()).toBeNull();
  });

  it("creates a constant workload with every class in the mix", () => {
    createWorkloadWithTwoClasses();

    expect(workloadOf()?.profile.kind).toBe("constant");
    expect(workloadOf()?.classMix).toHaveLength(2);
    expect(screen.getByRole("textbox", { name: "Rate (requests/s)" })).toBeDefined();
  });

  it("changes the load shape and shows the parameters of the new shape", () => {
    createWorkloadWithTwoClasses();

    fireEvent.change(screen.getByRole("combobox", { name: "Load shape" }), {
      target: { value: "spike" },
    });

    expect(screen.getByRole("textbox", { name: "Peak rate (requests/s)" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Spike duration (ms)" })).toBeDefined();
  });

  it("edits the rate and the duration", () => {
    createWorkloadWithTwoClasses();

    fireEvent.change(screen.getByRole("textbox", { name: "Rate (requests/s)" }), {
      target: { value: "300" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Duration (ms)" }), {
      target: { value: "30000" },
    });

    expect(workloadOf()?.profile).toEqual({ kind: "constant", requestsPerSecond: 300 });
    expect(workloadOf()?.durationMs).toBe(30_000);
  });

  it("removes a class from the mix and warns when the mix becomes empty", () => {
    createWorkloadWithTwoClasses();

    fireEvent.click(screen.getByRole("checkbox", { name: "Request class 1" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Request class 2" }));

    expect(workloadOf()?.classMix).toEqual([]);
    expect(screen.getByLabelText("Problems in the workload")).toBeDefined();
  });

  it("changes the seed and rejects values outside the range", () => {
    render(<WorkloadEditorContainer />);
    const input = screen.getByRole("textbox", { name: "Seed" });

    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.change(input, { target: { value: "-5" } });
    fireEvent.change(input, { target: { value: "99999999999" } });

    expect(useDocumentStore.getState().draft.seed).toBe(99);
  });

  it("flags a spike that outlasts the workload", () => {
    createWorkloadWithTwoClasses();
    fireEvent.change(screen.getByRole("combobox", { name: "Load shape" }), {
      target: { value: "spike" },
    });

    fireEvent.change(screen.getByRole("textbox", { name: "Duration (ms)" }), {
      target: { value: "1000" },
    });

    expect(screen.getByText("The spike must end before the workload does.")).toBeDefined();
  });
});
