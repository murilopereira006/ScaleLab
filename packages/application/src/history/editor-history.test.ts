import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EditorCommand } from "../editor-commands";
import { createEmptyProjectDraft, type ProjectDraft } from "../project-draft";
import {
  EMPTY_HISTORY,
  MAX_HISTORY_DEPTH,
  canRedo,
  canUndo,
  describeRedo,
  describeUndo,
  executeCommand,
  redo,
  undo,
  type EditorHistory,
} from "./editor-history";

const rename = (name: string, key?: string): EditorCommand => ({
  label: `Rename to ${name}`,
  ...(key === undefined ? {} : { coalesceKey: key }),
  apply: (draft) => ({ ...draft, name }),
});

function run(commands: readonly EditorCommand[]): { draft: ProjectDraft; history: EditorHistory } {
  return commands.reduce((state, command) => executeCommand(state.history, state.draft, command), {
    draft: createEmptyProjectDraft("start"),
    history: EMPTY_HISTORY,
  });
}

describe("editor history", () => {
  it("starts with nothing to undo or redo", () => {
    expect(canUndo(EMPTY_HISTORY)).toBe(false);
    expect(canRedo(EMPTY_HISTORY)).toBe(false);
    expect(undo(EMPTY_HISTORY)).toBeNull();
    expect(redo(EMPTY_HISTORY)).toBeNull();
  });

  it("undoes and redoes a command", () => {
    const { draft, history } = run([rename("one")]);

    const undone = undo(history);
    expect(undone?.draft.name).toBe("start");
    const redone = undone === null ? null : redo(undone.history);
    expect(redone?.draft).toBe(draft);
  });

  it("undoes commands in reverse order", () => {
    const { history } = run([rename("one"), rename("two"), rename("three")]);

    const first = undo(history);
    const second = first === null ? null : undo(first.history);

    expect(first?.draft.name).toBe("two");
    expect(second?.draft.name).toBe("one");
  });

  it("describes the step that undo and redo would affect", () => {
    const { history } = run([rename("one"), rename("two")]);
    const undone = undo(history);

    expect(describeUndo(history)).toBe("Rename to two");
    expect(describeRedo(history)).toBeNull();
    expect(undone === null ? null : describeRedo(undone.history)).toBe("Rename to two");
  });

  it("clears the redo stack when a new command is executed", () => {
    const { history } = run([rename("one"), rename("two")]);
    const undone = undo(history);
    if (undone === null) {
      throw new Error("expected an undo step");
    }

    const next = executeCommand(undone.history, undone.draft, rename("three"));

    expect(canRedo(next.history)).toBe(false);
  });

  it("ignores commands that change nothing", () => {
    const noop: EditorCommand = { label: "Nothing", apply: (draft) => draft };

    const { history } = run([noop]);

    expect(canUndo(history)).toBe(false);
  });

  it("merges consecutive commands with the same coalesce key into one step", () => {
    const { draft, history } = run([
      rename("a", "name"),
      rename("ab", "name"),
      rename("abc", "name"),
    ]);

    expect(draft.name).toBe("abc");
    expect(history.past).toHaveLength(1);
    expect(undo(history)?.draft.name).toBe("start");
  });

  it("does not merge across different keys or an unrelated step in between", () => {
    const { history } = run([rename("a", "k1"), rename("b", "k2"), rename("c", "k1")]);

    expect(history.past).toHaveLength(3);
  });

  it("does not merge after an undo", () => {
    const first = run([rename("a", "name")]);
    const undone = undo(first.history);
    if (undone === null) {
      throw new Error("expected an undo step");
    }
    const redoneState = redo(undone.history);
    if (redoneState === null) {
      throw new Error("expected a redo step");
    }

    const next = executeCommand(redoneState.history, redoneState.draft, rename("ab", "name"));

    expect(next.history.past).toHaveLength(1);
    expect(undo(next.history)?.draft.name).toBe("start");
  });

  it("keeps only the most recent steps", () => {
    const commands = Array.from({ length: MAX_HISTORY_DEPTH + 25 }, (_, index) =>
      rename(`n${index}`),
    );

    const { history } = run(commands);

    expect(history.past).toHaveLength(MAX_HISTORY_DEPTH);
  });

  it("restores the exact draft after any sequence of undos followed by as many redos", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 20 }),
        fc.nat({ max: 20 }),
        (names, undoCount) => {
          const { draft, history } = run(names.map((name) => rename(name)));
          let state = { draft, history };
          let performed = 0;
          for (let step = 0; step < undoCount; step += 1) {
            const result = undo(state.history);
            if (result === null) {
              break;
            }
            state = result;
            performed += 1;
          }
          for (let step = 0; step < performed; step += 1) {
            const result = redo(state.history);
            if (result === null) {
              break;
            }
            state = result;
          }

          expect(state.draft).toBe(draft);
        },
      ),
    );
  });
});
