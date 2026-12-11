import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft, projectDraftSchema } from "./project-draft";

describe("project draft", () => {
  it("starts empty but valid", () => {
    const draft = createEmptyProjectDraft("Blog");

    expect(draft.name).toBe("Blog");
    expect(draft.architecture.nodes).toEqual([]);
    expect(draft.workload).toBeNull();
    expect(projectDraftSchema.safeParse(draft).success).toBe(true);
  });

  it("rejects a seed outside the supported range", () => {
    const result = projectDraftSchema.safeParse({ ...createEmptyProjectDraft(), seed: -1 });

    expect(result.success).toBe(false);
  });

  it("rejects a non finite node position", () => {
    const result = projectDraftSchema.safeParse({
      ...createEmptyProjectDraft(),
      layout: { nodePositions: { app: { x: Number.POSITIVE_INFINITY, y: 0 } } },
    });

    expect(result.success).toBe(false);
  });
});
