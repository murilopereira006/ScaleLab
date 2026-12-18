import { Button, Popover } from "@scalelab/ui";
import { useI18n } from "../i18n";
import { ProjectFileControlsContainer } from "../editor/project-io/ProjectFileControlsContainer";
import { useDocumentStore } from "../editor/state/document-store";
import { useUiStore } from "../editor/state/ui-store";

/** The project's name, and what can be done to the project as a whole. */
export function ProjectMenuContainer() {
  const { t } = useI18n();
  const projectName = useDocumentStore((state) => state.draft.name);
  const showSheet = useUiStore((state) => state.showSheet);

  return (
    <Popover
      label={projectName}
      accessibleLabel={t("shell.projectMenuLabel", { name: projectName })}
      icon="chevron-down"
      variant="shell"
    >
      {(close) => (
        <>
          <p className="label-mono px-2 pt-1 pb-2 text-content-muted">{t("shell.projectMenu")}</p>
          <ProjectFileControlsContainer />
          <hr className="my-1 border-border-subtle" />
          <Button
            variant="ghost"
            className="justify-start"
            onClick={() => {
              close();
              showSheet("c4");
            }}
          >
            {t("menu.c4")}
          </Button>
        </>
      )}
    </Popover>
  );
}
