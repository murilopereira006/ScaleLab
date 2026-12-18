import { Button } from "@scalelab/ui";
import { lazy, Suspense, type ReactNode } from "react";
import { useI18n } from "../../i18n";
import {
  PANEL_TABS_BY_MODE,
  selectActivePanelTab,
  selectMode,
  useUiStore,
  type PanelTabId,
} from "../state/ui-store";
import { TrafficPanel } from "../traffic/TrafficPanel";
import { ValidationPanelContainer, useProjectIssues } from "../validation/ValidationPanelContainer";
import { Tabs, type TabDefinition } from "./Tabs";

/*
 * The panels load when their tab is first opened, so that the editor starts without the engines,
 * the charts, the price lists and the lessons. Traffic is what is open at the start, and the
 * validation panel gives the count on its tab, so those two are not lazy.
 */
const LearnPanelContainer = lazy(() =>
  import("../learn/LearnPanelContainer").then((module) => ({
    default: module.LearnPanelContainer,
  })),
);
const SystemsPanelContainer = lazy(() =>
  import("../systems/SystemsPanelContainer").then((module) => ({
    default: module.SystemsPanelContainer,
  })),
);
const PreviewPanelContainer = lazy(() =>
  import("../preview/PreviewPanelContainer").then((module) => ({
    default: module.PreviewPanelContainer,
  })),
);
const AdvisorPanelContainer = lazy(() =>
  import("../advisor/AdvisorPanelContainer").then((module) => ({
    default: module.AdvisorPanelContainer,
  })),
);
const CostPanelContainer = lazy(() =>
  import("../cost/CostPanelContainer").then((module) => ({ default: module.CostPanelContainer })),
);
const ScenarioManagerContainer = lazy(() =>
  import("../scenarios/ScenarioManagerContainer").then((module) => ({
    default: module.ScenarioManagerContainer,
  })),
);
const SimulationPanelContainer = lazy(() =>
  import("../simulation/SimulationPanelContainer").then((module) => ({
    default: module.SimulationPanelContainer,
  })),
);

const ALL_PANEL_TAB_IDS: readonly PanelTabId[] = [
  ...new Set(Object.values(PANEL_TABS_BY_MODE).flat()),
];

function isPanelTabId(value: string): value is PanelTabId {
  return ALL_PANEL_TAB_IDS.some((tabId) => tabId === value);
}

/** Panels that bring no margin of their own are set inside the dock's padding. */
function Padded({ children }: { readonly children: ReactNode }) {
  return <div className="p-4">{children}</div>;
}

function PanelContent({ tabId }: { readonly tabId: PanelTabId }) {
  switch (tabId) {
    case "traffic":
      return <TrafficPanel />;
    case "validation":
      return <ValidationPanelContainer />;
    case "preview":
      return (
        <Padded>
          <PreviewPanelContainer />
        </Padded>
      );
    case "cost":
      return (
        <Padded>
          <CostPanelContainer />
        </Padded>
      );
    case "systems":
      return (
        <Padded>
          <SystemsPanelContainer />
        </Padded>
      );
    case "run":
      return (
        <Padded>
          <SimulationPanelContainer />
        </Padded>
      );
    case "scenarios":
      return (
        <Padded>
          <ScenarioManagerContainer />
        </Padded>
      );
    case "advisor":
      return (
        <Padded>
          <AdvisorPanelContainer />
        </Padded>
      );
    case "challenges":
      return (
        <Padded>
          <LearnPanelContainer />
        </Padded>
      );
  }
}

/** The dock under the canvas: the sections of the current mode, and only those. */
export function BottomPanelContainer() {
  const { t } = useI18n();
  const mode = useUiStore(selectMode);
  const selectedTabId = useUiStore(selectActivePanelTab);
  const setActivePanelTab = useUiStore((state) => state.setActivePanelTab);
  const isCollapsed = useUiStore((state) => state.isDockCollapsed);
  const toggleDock = useUiStore((state) => state.toggleDock);
  const issueCount = useProjectIssues().length;

  const labels: Readonly<Record<PanelTabId, string>> = {
    traffic: t("panel.tab.traffic"),
    validation:
      issueCount === 0
        ? t("panel.tab.validation")
        : t("panel.tab.validationCount", { count: issueCount }),
    preview: t("panel.tab.preview"),
    cost: t("panel.tab.cost"),
    systems: t("panel.tab.systems"),
    run: t("panel.tab.run"),
    scenarios: t("panel.tab.scenarios"),
    advisor: t("panel.tab.advisor"),
    challenges: t("panel.tab.challenges"),
  };
  const tabs: readonly TabDefinition[] = PANEL_TABS_BY_MODE[mode].map((id) => ({
    id,
    label: labels[id],
  }));

  return (
    <Tabs
      tabs={tabs}
      selectedTabId={selectedTabId}
      onSelectTab={(tabId) => {
        if (isPanelTabId(tabId)) {
          setActivePanelTab(tabId);
        }
      }}
      label={t("panel.label")}
      isCollapsed={isCollapsed}
      trailing={
        <Button
          variant="ghost"
          size="sm"
          icon={isCollapsed ? "chevron-left" : "chevron-down"}
          iconOnly
          aria-expanded={!isCollapsed}
          onClick={toggleDock}
        >
          {isCollapsed ? t("dock.expand") : t("dock.collapse")}
        </Button>
      }
    >
      <Suspense
        fallback={
          <p role="status" className="p-4 text-content-muted">
            {t("panel.loading")}
          </p>
        }
      >
        <PanelContent tabId={selectedTabId} />
      </Suspense>
    </Tabs>
  );
}
