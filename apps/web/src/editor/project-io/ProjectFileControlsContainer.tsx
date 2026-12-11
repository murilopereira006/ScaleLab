import { PROJECT_FILE_LIMITS, exportProjectFile, importProjectFile } from "@scalelab/application";
import { ValidationError } from "@scalelab/domain";
import { requestNewProject, requestReplaceProject } from "../confirmations/delete-confirmations";
import { componentRegistry } from "../component-registry";
import { selectReplaceDraft, useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { downloadTextFile } from "./download-text-file";
import { createExportFileName } from "./file-name";
import { ProjectFileControls } from "./ProjectFileControls";

/** Largest file the import accepts, in bytes. A character takes at least one byte. */
const MAX_IMPORT_BYTES = PROJECT_FILE_LIMITS.maxFileCharacters;

function describeError(error: unknown): { title: string; details: string[] } {
  if (error instanceof ValidationError) {
    const details = error.issues.length > 0 ? error.issues.map((issue) => issue.message) : [];
    return { title: error.message, details };
  }
  return {
    title: "Something went wrong.",
    details: [error instanceof Error ? error.message : "Unknown error"],
  };
}

export function ProjectFileControlsContainer() {
  const replaceDraft = useDocumentStore(selectReplaceDraft);
  const showProjectMessage = useUiStore((state) => state.showProjectMessage);
  const clearSelection = useUiStore((state) => state.clearSelection);

  function handleExport() {
    const { draft } = useDocumentStore.getState();
    try {
      const text = exportProjectFile(draft, componentRegistry, new Date());
      downloadTextFile(createExportFileName(draft.name), text);
      showProjectMessage({ tone: "info", title: "Project exported.", details: [] });
    } catch (error) {
      showProjectMessage({ tone: "error", ...describeError(error) });
    }
  }

  async function handleImportFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      showProjectMessage({
        tone: "error",
        title: "The file is too large to import.",
        details: [`The limit is ${MAX_IMPORT_BYTES / (1024 * 1024)} MB.`],
      });
      return;
    }
    try {
      const draft = importProjectFile(await file.text(), componentRegistry);
      requestReplaceProject({
        title: "Replace the current project?",
        message: `Importing "${draft.name}" replaces the project you are working on. Export the current one first if you want to keep it. This cannot be undone.`,
        confirmLabel: "Replace project",
        replace: () => {
          replaceDraft(draft);
          clearSelection();
          showProjectMessage({ tone: "info", title: `Imported "${draft.name}".`, details: [] });
        },
      });
    } catch (error) {
      showProjectMessage({ tone: "error", ...describeError(error) });
    }
  }

  return (
    <ProjectFileControls
      onExport={handleExport}
      onImportFile={(file) => void handleImportFile(file)}
      onNewProject={requestNewProject}
    />
  );
}
