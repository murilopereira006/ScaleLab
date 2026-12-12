import { PROJECT_FILE_LIMITS, exportProjectFile } from "@scalelab/application";
import { ValidationError } from "@scalelab/domain";
import { useEffect, useRef, useState } from "react";
import {
  ImportCancelledError,
  createImportClient,
  type ImportClient,
} from "../../simulation/import/import-client";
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
  const [isImporting, setIsImporting] = useState(false);
  const client = useRef<ImportClient | null>(null);

  // An import that is still going when the page leaves is ended, and its worker with it.
  useEffect(
    () => () => {
      client.current?.cancel();
    },
    [],
  );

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
    client.current ??= createImportClient();
    setIsImporting(true);
    try {
      const draft = await client.current.import(file);
      setIsImporting(false);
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
      if (error instanceof ImportCancelledError) {
        // The user's own doing: the project was not changed, and the button says so.
        setIsImporting(false);
        showProjectMessage({ tone: "info", title: t("projectFile.importCancelled"), details: [] });
        return;
      }
      setIsImporting(false);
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
      isImporting={isImporting}
      onCancelImport={() => {
        client.current?.cancel();
      }}
      onNewProject={() => {
        requestNewProject(i18n);
      }}
    />
  );
}
