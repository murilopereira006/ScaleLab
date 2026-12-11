import { PROJECT_FILE_LIMITS, exportProjectFile, importProjectFile } from "@scalelab/application";
import { ValidationError } from "@scalelab/domain";
import { translateIssue, useI18n, type I18nContextValue } from "../../i18n";
import { requestNewProject, requestReplaceProject } from "../confirmations/delete-confirmations";
import { componentRegistry } from "../component-registry";
import { selectReplaceDraft, useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { downloadTextFile } from "./download-text-file";
import { createExportFileName } from "./file-name";
import { ProjectFileControls } from "./ProjectFileControls";

const BYTES_PER_MEGABYTE = 1024 * 1024;
/** Largest file the import accepts, in bytes. A character takes at least one byte. */
const MAX_IMPORT_BYTES = PROJECT_FILE_LIMITS.maxFileCharacters;

/** Title and details for a failed operation, with every known problem translated. */
function describeError(
  error: unknown,
  title: string,
  i18n: I18nContextValue,
): { title: string; details: string[] } {
  if (error instanceof ValidationError) {
    return { title, details: error.issues.map((issue) => translateIssue(issue, i18n)) };
  }
  return {
    title: i18n.t("projectFile.unexpected"),
    details: [error instanceof Error ? error.message : String(error)],
  };
}

export function ProjectFileControlsContainer() {
  const i18n = useI18n();
  const { t } = i18n;
  const replaceDraft = useDocumentStore(selectReplaceDraft);
  const showProjectMessage = useUiStore((state) => state.showProjectMessage);
  const clearSelection = useUiStore((state) => state.clearSelection);

  function handleExport() {
    const { draft } = useDocumentStore.getState();
    try {
      const text = exportProjectFile(draft, componentRegistry, new Date());
      downloadTextFile(createExportFileName(draft.name), text);
      showProjectMessage({ tone: "info", title: t("projectFile.exported"), details: [] });
    } catch (error) {
      showProjectMessage({
        tone: "error",
        ...describeError(error, t("projectFile.exportFailed"), i18n),
      });
    }
  }

  async function handleImportFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      showProjectMessage({
        tone: "error",
        title: t("projectFile.importTooLarge"),
        details: [
          t("projectFile.importLimit", { megabytes: MAX_IMPORT_BYTES / BYTES_PER_MEGABYTE }),
        ],
      });
      return;
    }
    try {
      const draft = importProjectFile(await file.text(), componentRegistry);
      requestReplaceProject({
        title: t("confirm.replaceProject.title"),
        message: t("confirm.replaceProject.message", { name: draft.name }),
        confirmLabel: t("confirm.replaceProject.confirm"),
        replace: () => {
          replaceDraft(draft);
          clearSelection();
          showProjectMessage({
            tone: "info",
            title: t("projectFile.imported", { name: draft.name }),
            details: [],
          });
        },
      });
    } catch (error) {
      showProjectMessage({
        tone: "error",
        ...describeError(error, t("projectFile.importFailed"), i18n),
      });
    }
  }

  return (
    <ProjectFileControls
      onExport={handleExport}
      onImportFile={(file) => void handleImportFile(file)}
      onNewProject={() => {
        requestNewProject(i18n);
      }}
    />
  );
}
