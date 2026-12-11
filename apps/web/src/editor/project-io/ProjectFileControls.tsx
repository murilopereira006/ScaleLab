import { useRef } from "react";

interface ProjectFileControlsProps {
  readonly onExport: () => void;
  readonly onImportFile: (file: File) => void;
  readonly onNewProject: () => void;
}

const buttonClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-sm text-content hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function ProjectFileControls({
  onExport,
  onImportFile,
  onNewProject,
}: ProjectFileControlsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div role="group" aria-label="Project file" className="flex gap-2">
      <button type="button" className={buttonClassName} onClick={onNewProject}>
        New project
      </button>
      <button type="button" className={buttonClassName} onClick={onExport}>
        Export
      </button>
      <button
        type="button"
        className={buttonClassName}
        onClick={() => {
          fileInputRef.current?.click();
        }}
      >
        Import
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Project file to import"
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
