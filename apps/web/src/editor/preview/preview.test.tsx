import { analyzeArchitecture, type AnalyticalResult } from "@scalelab/analytical-engine";
import {
  EMPTY_HISTORY,
  createEmptyProjectDraft,
  type ProjectDraft,
  projectDraftSchema,
} from "@scalelab/application";
import { mapGraphToSimulationInput } from "@scalelab/application";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { AnalysisCancelledError, type AnalyticalWorkerClient } from "../../simulation";
import { useDocumentStore } from "../state/document-store";
import { PreviewPanel } from "./PreviewPanel";
import { usePreviewStore } from "./preview-store";
import { PREVIEW_DEBOUNCE_MS, useAnalyticalPreview } from "./useAnalyticalPreview";

function createCompleteDraft(rate = 100): ProjectDraft {
  return projectDraftSchema.parse({
    name: "P",
    architecture: {
      name: "P",
      nodes: [
        { id: "clients", componentType: "traffic-generator", name: "Clients", config: {} },
        {
          id: "api",
          componentType: "application-server",
          name: "API",
          config: {
            replicas: 1,
            coresPerReplica: 2,
            maxConcurrencyPerReplica: 20,
            maxQueueLengthPerReplica: 5,
          },
        },
      ],
      edges: [
        {
          id: "e1",
          sourceNodeId: "clients",
          sourcePortId: "requests",
          targetNodeId: "api",
          targetPortId: "requests",
        },
      ],
    },
    requestClasses: [
      { id: "read", name: "Read", clientTimeoutMs: 1000, steps: [{ nodeId: "api", cpuTimeMs: 5 }] },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
    interventions: [],
    layout: { nodePositions: {} },
  });
}

const resultFor = (draft: ProjectDraft): AnalyticalResult =>
  analyzeArchitecture(mapGraphToSimulationInput(draft));
const names = {
  nameOfNode: (id: string) => (id === "api" ? "API" : id),
  nameOfClass: () => "Read",
};

describe("PreviewPanel", () => {
  it("always says that it is an estimate of a model", () => {
    renderWithLocale(
      <PreviewPanel preview={{ status: "incomplete", issueCount: 2 }} {...names} />,
      "en",
    );

    expect(screen.getByText(/not a measurement of a real system/)).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("2 things to fix");
  });

  it("shows the bottleneck, the headroom and the latency of each class", () => {
    const result = resultFor(createCompleteDraft());

    renderWithLocale(<PreviewPanel preview={{ status: "ready", result }} {...names} />, "en");

    expect(screen.getByText(/CPU of API at 25%/)).toBeDefined();
    expect(screen.getByText(/The load can grow about 4×/)).toBeDefined();
    expect(screen.getByText(/Read: 100 requests\/s, mean latency/)).toBeDefined();
  });

  it("speaks Portuguese, with Portuguese number formatting", () => {
    const result = resultFor(createCompleteDraft(1234.5));

    renderWithLocale(<PreviewPanel preview={{ status: "ready", result }} {...names} />, "pt-BR");

    expect(
      screen.getByText(/Estimativa no pico da carga de trabalho: 1\.234,5 requisições\/s/),
    ).toBeDefined();
    expect(screen.getByText(/não é uma medição|não uma medição/)).toBeDefined();
    expect(screen.getByRole("heading", { name: "Recurso limitante" })).toBeDefined();
  });

  it("keeps the previous result visible while a new one is calculated", () => {
    const result = resultFor(createCompleteDraft());

    renderWithLocale(
      <PreviewPanel preview={{ status: "analyzing", previous: result }} {...names} />,
      "en",
    );

    expect(screen.getByRole("status").textContent).toBe("Calculating…");
    expect(screen.getByRole("heading", { name: "Limiting resource" })).toBeDefined();
  });

  it("reports a failure as an alert", () => {
    renderWithLocale(<PreviewPanel preview={{ status: "failed" }} {...names} />, "en");

    expect(screen.getByRole("alert").textContent).toBe("The estimate could not be calculated.");
  });
});

class StubClient {
  readonly inputs: unknown[] = [];
  cancelled = 0;
  disposed = false;
  run(input: unknown) {
    this.inputs.push(input);
    return Promise.resolve(resultFor(useDocumentStore.getState().draft));
  }
  cancel() {
    this.cancelled += 1;
  }
  dispose() {
    this.disposed = true;
  }
}

describe("useAnalyticalPreview", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
    usePreviewStore.setState({ preview: { status: "incomplete", issueCount: 0 } });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function Host({ client }: { client: StubClient }) {
    useAnalyticalPreview(client as unknown as AnalyticalWorkerClient);
    return null;
  }

  it("says the project is incomplete instead of analyzing it", async () => {
    const client = new StubClient();
    render(<Host client={client} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);
    });

    expect(client.inputs).toHaveLength(0);
    expect(usePreviewStore.getState().preview.status).toBe("incomplete");
  });

  it("analyzes a complete project after a pause in editing, once for several quick edits", async () => {
    const client = new StubClient();
    render(<Host client={client} />);

    act(() => {
      useDocumentStore.setState({ draft: createCompleteDraft(100) });
      useDocumentStore.setState({ draft: createCompleteDraft(150) });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);
    });

    expect(client.inputs).toHaveLength(1);
    expect(usePreviewStore.getState().preview.status).toBe("ready");
  });

  it("releases the worker when it is unmounted", () => {
    const client = new StubClient();
    const { unmount } = render(<Host client={client} />);

    unmount();

    expect(client.disposed).toBe(true);
  });

  it("does not show a failure for an analysis that was only cancelled", async () => {
    const client = new StubClient();
    client.run = () => Promise.reject(new AnalysisCancelledError());
    render(<Host client={client} />);

    act(() => {
      useDocumentStore.setState({ draft: createCompleteDraft() });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);
    });

    expect(usePreviewStore.getState().preview.status).toBe("analyzing");
  });
});
