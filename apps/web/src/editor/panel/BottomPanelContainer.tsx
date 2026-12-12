import { useI18n } from "../../i18n";
import { RequestClassEditorContainer } from "../request-classes/RequestClassEditorContainer";
import { selectActivePanelTab, useUiStore, type PanelTabId } from "../state/ui-store";
import { ValidationPanelContainer, useProjectIssues } from "../validation/ValidationPanelContainer";
import { PreviewPanelContainer } from "../preview/PreviewPanelContainer";
import { AdvisorPanelContainer } from "../advisor/AdvisorPanelContainer";
import { CostPanelContainer } from "../cost/CostPanelContainer";
import { ScenarioManagerContainer } from "../scenarios/ScenarioManagerContainer";
import { LearnPanelContainer } from "../learn/LearnPanelContainer";
import { C4ViewContainer } from "../c4/C4ViewContainer";
import { SystemsPanelContainer } from "../systems/SystemsPanelContainer";
import { SimulationPanelContainer } from "../simulation/SimulationPanelContainer";
import { WorkloadEditorContainer } from "../workload/WorkloadEditorContainer";
import { Tabs, type TabDefinition } from "./Tabs";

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
    </Tabs>
  );
}
