import {
  EMPTY_HISTORY,
  InfrastructureError,
  ValidationError,
  createAddNodeCommand,
  createEmptyProjectDraft,
  componentTypeIdSchema,
  defineNodeDefinition,
  type ProjectDraft,
  type ProjectRepository,
} from "@scalelab/application";
import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { useDocumentStore } from "../state/document-store";
import { SaveStatus } from "./SaveStatus";
import { AUTOSAVE_DELAY_MS, useProjectPersistence } from "./useProjectPersistence";

/** In-memory stand-in for the repository port, so the hook is tested without IndexedDB. */
class MemoryRepository implements ProjectRepository {
  saved: ProjectDraft | null;
  readonly saves: ProjectDraft[] = [];
  loadError: Error | null = null;
  saveError: Error | null = null;

  constructor(saved: ProjectDraft | null = null) {
    this.saved = saved;
  }

  load(): Promise<ProjectDraft | null> {
    return this.loadError === null ? Promise.resolve(this.saved) : Promise.reject(this.loadError);
  }

  save(draft: ProjectDraft): Promise<void> {
    if (this.saveError !== null) {
      return Promise.reject(this.saveError);
    }
    this.saved = draft;
    this.saves.push(draft);
    return Promise.resolve();
  }

  clear(): Promise<void> {
    this.saved = null;
    return Promise.resolve();
  }
}

const definition = defineNodeDefinition({
  type: componentTypeIdSchema.parse("cache"),
  displayName: "Cache",
  description: "Cache",
  category: "storage",
  ports: [],
  configSchema: z.object({}),
  defaultConfig: {},
  isSimulatable: false,
});
const addNode = () => {
  useDocumentStore
    .getState()
    .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
};

beforeEach(() => {
  vi.useFakeTimers();
  useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useProjectPersistence", () => {
  it("restores the saved project", async () => {
    const repository = new MemoryRepository(createEmptyProjectDraft("Saved project"));

    const { result } = renderHook(() => useProjectPersistence(repository));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(useDocumentStore.getState().draft.name).toBe("Saved project");
    expect(result.current.kind).toBe("saved");
  });

  it("does not overwrite the saved project with the empty one while restoring", async () => {
    const repository = new MemoryRepository(createEmptyProjectDraft("Saved project"));

    renderHook(() => useProjectPersistence(repository));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
    });

    expect(repository.saves).toHaveLength(0);
  });

  it("saves changes after a pause in editing, merging rapid edits into one write", async () => {
    const repository = new MemoryRepository();
    const { result } = renderHook(() => useProjectPersistence(repository));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    act(() => {
      addNode();
      addNode();
    });
    expect(result.current.kind).toBe("saving");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    });

    expect(repository.saves).toHaveLength(1);
    expect(repository.saves[0]?.architecture.nodes).toHaveLength(2);
    expect(result.current.kind).toBe("saved");
  });

  it("reports a failed save", async () => {
    const repository = new MemoryRepository();
    repository.saveError = new InfrastructureError("STORAGE_FAILURE", "Could not save the project");
    const { result } = renderHook(() => useProjectPersistence(repository));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    act(() => {
      addNode();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    });

    expect(result.current).toEqual({ kind: "save-failed", message: "Could not save the project" });
  });

  it("starts a new project and reports when the saved one cannot be read", async () => {
    const repository = new MemoryRepository();
    repository.loadError = new ValidationError("The saved project could not be read", []);

    const { result } = renderHook(() => useProjectPersistence(repository));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(result.current.kind).toBe("restore-failed");
    act(() => {
      addNode();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    });
    expect(repository.saves).toHaveLength(1);
  });

  it("writes pending changes when the component unmounts", async () => {
    const repository = new MemoryRepository();
    const { unmount } = renderHook(() => useProjectPersistence(repository));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    act(() => {
      addNode();
    });

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(repository.saves).toHaveLength(1);
  });
});

describe("SaveStatus", () => {
  it("announces progress politely and problems as alerts", () => {
    const { rerender } = render(<SaveStatus status={{ kind: "saving" }} />);
    expect(screen.getByRole("status").textContent).toBe("Saving…");

    rerender(<SaveStatus status={{ kind: "save-failed", message: "disk full" }} />);
    expect(screen.getByRole("alert").textContent).toContain("disk full");
  });
});
