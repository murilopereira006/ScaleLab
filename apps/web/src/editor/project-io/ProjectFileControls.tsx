import { useRef } from "react";
import { useI18n } from "../../i18n";

interface ProjectFileControlsProps {
  readonly onExport: () => void;
  readonly onImportFile: (file: File) => void;
  readonly onNewProject: () => void;
  /** A file is being read and checked in the background. */
  readonly isImporting: boolean;
  readonly onCancelImport: () => void;
}

const buttonClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-sm text-content hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function ProjectFileControls({
  onExport,
  onImportFile,
  onNewProject,
  isImporting,
  onCancelImport,
}: ProjectFileControlsProps) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div role="group" aria-label={t("projectFile.groupLabel")} className="flex flex-wrap gap-2">
      <button type="button" className={buttonClassName} onClick={onNewProject}>
        {t("projectFile.new")}
      </button>
      <button type="button" className={buttonClassName} onClick={onExport}>
        {t("projectFile.export")}
      </button>
      <button
        type="button"
        className={buttonClassName}
        onClick={() => {
          fileInputRef.current?.click();
        }}
      >
        {t("projectFile.import")}
      </button>
      {isImporting ? (
        <>
          <span role="status" className="self-center text-sm text-content-muted">
            {t("projectFile.importing")}
          </span>
          <button type="button" className={buttonClassName} onClick={onCancelImport}>
            {t("projectFile.importCancel")}
          </button>
        </>
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label={t("projectFile.importInput")}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          // Reset so that choosing the same file again still triggers a change.
          event.target.value = "";
          if (file !== undefined) {
            onImportFile(file);
          }
        }}
      />
    </div>
  );
}
