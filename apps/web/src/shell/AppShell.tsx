import type { ReactNode } from "react";
import { useI18n } from "../i18n";
import { WorkspaceRegion } from "./WorkspaceRegion";

export type DockSize = "regular" | "tall";

interface AppShellProps {
  /** Left of the bar, after the wordmark: the project and its save status. */
  readonly barStart?: ReactNode;
  /** Middle of the bar: the mode switch. */
  readonly barCenter?: ReactNode;
  /** Right of the bar: readiness, help and settings. */
  readonly barEnd?: ReactNode;
  /** Id the mode switch points to; the workspace is what the modes change. */
  readonly workspaceId?: string;
  readonly palette?: ReactNode;
  readonly canvas?: ReactNode;
  /** A strip over the canvas, outside it: the headline of a run while simulating. */
  readonly canvasHeader?: ReactNode;
  readonly inspector?: ReactNode;
  readonly bottomPanel?: ReactNode;
  /** Banner shown under the bar, for results of project level actions. */
  readonly notification?: ReactNode;
  readonly isPaletteCollapsed?: boolean;
  readonly isPaletteHidden?: boolean;
  readonly isInspectorVisible?: boolean;
  readonly isDockCollapsed?: boolean;
  readonly dockSize?: DockSize;
}

const DOCK_HEIGHT_CLASS_NAME: Readonly<Record<DockSize, string>> = {
  regular: "md:h-[38%]",
  tall: "md:h-[56%]",
};

/**
 * The frame of the application: an ink bar with the project, the mode and the preferences; under
 * it the canvas, with the component palette on its left, the inspector on its right when
 * something is selected, and the dock of the current mode below it.
 */
export function AppShell({
  barStart,
  barCenter,
  barEnd,
  workspaceId,
  palette,
  canvas,
  canvasHeader,
  inspector,
  bottomPanel,
  notification,
  isPaletteCollapsed = false,
  isPaletteHidden = false,
  isInspectorVisible = true,
  isDockCollapsed = false,
  dockSize = "regular",
}: AppShellProps) {
  const { t } = useI18n();
  const paletteWidth = isPaletteCollapsed ? "md:w-14" : "md:w-60";

  return (
    <div className="grid min-h-dvh grid-rows-[auto_auto_minmax(0,1fr)] bg-surface text-content md:h-dvh">
      <header className="relative z-20 flex flex-wrap items-center gap-x-3 gap-y-2 bg-shell px-3 py-2 text-on-shell xl:h-14 xl:flex-nowrap xl:py-0">
        <h1 className="font-pixel text-xl leading-none tracking-tight">{t("app.name")}</h1>
        <div className="flex min-w-0 items-center gap-2">{barStart}</div>
        <div className="order-last flex w-full justify-center xl:order-none xl:w-auto xl:flex-1">
          {barCenter}
        </div>
        <div className="ml-auto flex items-center gap-1 xl:ml-0">{barEnd}</div>
      </header>

      <div>{notification}</div>

      <div
        id={workspaceId}
        className="grid min-h-0 grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)_auto]"
      >
        {isPaletteHidden ? (
          <div className="hidden md:block" />
        ) : (
          <WorkspaceRegion
            as="aside"
            title={t("shell.region.palette")}
            isTitleVisuallyHidden={isPaletteCollapsed}
            className={`border-b border-border-subtle bg-surface-raised transition-[width] duration-200 ease-out md:overflow-y-auto md:border-r md:border-b-0 ${paletteWidth}`}
          >
            {palette}
          </WorkspaceRegion>
        )}

        <div className="flex min-h-0 flex-col">
          {canvasHeader}
          <WorkspaceRegion
            as="main"
            title={t("shell.region.canvas")}
            isTitleVisuallyHidden
            className="relative flex min-h-96 flex-1 flex-col bg-surface"
          >
            {canvas}
          </WorkspaceRegion>
          <WorkspaceRegion
            as="section"
            title={t("shell.region.analysis")}
            isTitleVisuallyHidden
            className={`flex min-h-0 flex-col border-t border-border bg-surface-raised transition-[height] duration-300 ease-out ${isDockCollapsed ? "" : `min-h-48 ${DOCK_HEIGHT_CLASS_NAME[dockSize]}`}`}
          >
            {bottomPanel}
          </WorkspaceRegion>
        </div>

        {isInspectorVisible ? (
          <WorkspaceRegion
            as="aside"
            title={t("shell.region.inspector")}
            className="border-t border-border-subtle bg-surface-raised md:w-[19rem] md:overflow-y-auto md:border-t-0 md:border-l"
          >
            {inspector}
          </WorkspaceRegion>
        ) : (
          <div className="hidden md:block" />
        )}
      </div>
    </div>
  );
}
