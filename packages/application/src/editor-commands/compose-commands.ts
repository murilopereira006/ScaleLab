import type { EditorCommand } from "./editor-command";

/** Runs several commands in order as one user action, so they undo together. */
export function composeCommands(label: string, commands: readonly EditorCommand[]): EditorCommand {
  return {
    label,
    apply: (draft) => commands.reduce((current, command) => command.apply(current), draft),
  };
}
