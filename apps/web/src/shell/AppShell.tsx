import type { ReactNode } from "react";
import { useI18n } from "../i18n";
import { WorkspaceRegion } from "./WorkspaceRegion";

const REGION_SURFACE_CLASS_NAME = "border-border bg-surface-sunken";

interface AppShellProps {
  readonly headerActions?: ReactNode;
  readonly palette?: ReactNode;
  readonly canvas?: ReactNode;
  readonly inspector?: ReactNode;
  readonly bottomPanel?: ReactNode;
  /** Banner shown under the header, for results of project level actions. */
  readonly notification?: ReactNode;
}

export function AppShell({
  headerActions,
  palette,
  canvas,
  inspector,
  bottomPanel,
  notification,
}: AppShellProps) {
  const { t } = useI18n();

  return (
    <div className="grid min-h-dvh grid-rows-[auto_auto_minmax(0,1fr)_auto] md:h-dvh bg-surface text-content">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised px-4 py-3">
        <h1 className="text-lg font-semibold">{t("app.name")}</h1>
        {headerActions}
      </header>

      <div>{notification}</div>

      <div className="grid min-h-0 grid-cols-1 md:grid-cols-[16rem_1fr_18rem]">
        <WorkspaceRegion
          as="aside"
          title={t("shell.region.palette")}
          className={`${REGION_SURFACE_CLASS_NAME} border-b md:overflow-y-auto md:border-r md:border-b-0`}
        >
          {palette}
        </WorkspaceRegion>
        <WorkspaceRegion
          as="main"
          title={t("shell.region.canvas")}
          isTitleVisuallyHidden
          className="flex min-h-96 flex-col bg-surface"
        >
          {canvas}
        </WorkspaceRegion>
        <WorkspaceRegion
          as="aside"
          title={t("shell.region.inspector")}
          className={`${REGION_SURFACE_CLASS_NAME} border-t md:overflow-y-auto md:border-t-0 md:border-l`}
        >
          {inspector}
        </WorkspaceRegion>
      </div>

      <WorkspaceRegion
        as="section"
        title={t("shell.region.analysis")}
        className={`${REGION_SURFACE_CLASS_NAME} max-h-[45dvh] min-h-32 overflow-y-auto border-t`}
      >
        {bottomPanel}
      </WorkspaceRegion>
    </div>
  );
}
