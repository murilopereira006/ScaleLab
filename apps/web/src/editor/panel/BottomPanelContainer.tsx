import { lazy, Suspense } from "react";
import { useI18n } from "../../i18n";
import { RequestClassEditorContainer } from "../request-classes/RequestClassEditorContainer";
import { selectActivePanelTab, useUiStore, type PanelTabId } from "../state/ui-store";
import { ValidationPanelContainer, useProjectIssues } from "../validation/ValidationPanelContainer";
import { Tabs, type TabDefinition } from "./Tabs";

/*
 * The panels load when their tab is first opened, so that the editor starts without the engines,
 * the charts, the price lists and the lessons. The panel of request classes is what is open at
 * the start, and the validation panel gives the count on its tab, so those two are not lazy.
 */
const LearnPanelContainer = lazy(() =>
  import("../learn/LearnPanelContainer").then((module) => ({
    default: module.LearnPanelContainer,
  })),
);
const C4ViewContainer = lazy(() =>
  import("../c4/C4ViewContainer").then((module) => ({ default: module.C4ViewContainer })),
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
const ReferencePanel = lazy(() =>
  import("../reference/ReferencePanel").then((module) => ({ default: module.ReferencePanel })),
);
const WorkloadEditorContainer = lazy(() =>
  import("../workload/WorkloadEditorContainer").then((module) => ({
    default: module.WorkloadEditorContainer,
  })),
);

const PANEL_TAB_IDS: readonly PanelTabId[] = [
  "request-classes",
  "workload",
  "validation",
  "preview",
  "simulation",
  "cost",
  "advisor",
  "scenarios",
  "systems",
  "c4",
  "learn",
  "reference",
];

function isPanelTabId(value: string): value is PanelTabId {
  return PANEL_TAB_IDS.some((tabId) => tabId === value);
}

export function BottomPanelContainer() {
  const { t } = useI18n();
  const selectedTabId = useUiStore(selectActivePanelTab);
  const setActivePanelTab = useUiStore((state) => state.setActivePanelTab);
  const issueCount = useProjectIssues().length;

  const tabs: readonly TabDefinition[] = [
    { id: "request-classes", label: t("panel.tab.requestClasses") },
    { id: "learn", label: t("panel.tab.learn") },
    { id: "systems", label: t("panel.tab.systems") },
    { id: "c4", label: t("panel.tab.c4") },
    { id: "preview", label: t("panel.tab.preview") },
    { id: "simulation", label: t("panel.tab.simulation") },
    { id: "scenarios", label: t("panel.tab.scenarios") },
    { id: "advisor", label: t("panel.tab.advisor") },
    { id: "cost", label: t("panel.tab.cost") },
    { id: "workload", label: t("panel.tab.workload") },
    { id: "reference", label: t("panel.tab.reference") },
    {
      id: "validation",
      label:
        issueCount === 0
          ? t("panel.tab.validation")
          : t("panel.tab.validationCount", { count: issueCount }),
    },
  ];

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
    >
      <Suspense
        fallback={
          <p role="status" className="p-4 text-content-muted">
            {t("panel.loading")}
          </p>
        }
      >
        {selectedTabId === "reference" ? <ReferencePanel /> : null}
        {selectedTabId === "workload" ? <WorkloadEditorContainer /> : null}
        {selectedTabId === "learn" ? <LearnPanelContainer /> : null}
        {selectedTabId === "systems" ? <SystemsPanelContainer /> : null}
        {selectedTabId === "c4" ? <C4ViewContainer /> : null}
        {selectedTabId === "preview" ? <PreviewPanelContainer /> : null}
        {selectedTabId === "simulation" ? <SimulationPanelContainer /> : null}
        {selectedTabId === "scenarios" ? <ScenarioManagerContainer /> : null}
        {selectedTabId === "advisor" ? <AdvisorPanelContainer /> : null}
        {selectedTabId === "cost" ? <CostPanelContainer /> : null}
        {selectedTabId === "validation" ? <ValidationPanelContainer /> : null}
        {selectedTabId === "request-classes" ? <RequestClassEditorContainer /> : null}
      </Suspense>
    </Tabs>
  );
}
