import type { PersistenceStatus } from "./persistence-status";

interface SaveStatusProps {
  readonly status: PersistenceStatus;
}

function describe(status: PersistenceStatus): string {
  switch (status.kind) {
    case "restoring":
      return "Loading your project…";
    case "saving":
      return "Saving…";
    case "saved":
      return "All changes saved in this browser";
    case "save-failed":
      return `Could not save: ${status.message}. Your latest changes may be lost if you close this tab.`;
    case "restore-failed":
      return `Your previous project could not be opened (${status.message}). A copy was kept and a new project was started.`;
  }
}

/** Always visible, and announced politely when it changes. */
export function SaveStatus({ status }: SaveStatusProps) {
  const isProblem = status.kind === "save-failed" || status.kind === "restore-failed";
  return (
    <p
      role={isProblem ? "alert" : "status"}
      className={`max-w-md text-sm ${isProblem ? "text-danger" : "text-content-muted"}`}
    >
      {describe(status)}
    </p>
  );
}
