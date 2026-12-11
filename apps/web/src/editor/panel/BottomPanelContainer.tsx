import { RequestClassEditorContainer } from "../request-classes/RequestClassEditorContainer";
import { selectActivePanelTab, useUiStore, type PanelTabId } from "../state/ui-store";
import { ValidationPanelContainer, useProjectIssues } from "../validation/ValidationPanelContainer";
import { WorkloadEditorContainer } from "../workload/WorkloadEditorContainer";
import { Tabs, type TabDefinition } from "./Tabs";

const PANEL_TAB_IDS: readonly PanelTabId[] = ["request-classes", "workload", "validation"];

function isPanelTabId(value: string): value is PanelTabId {
  return PANEL_TAB_IDS.some((tabId) => tabId === value);
}

export function BottomPanelContainer() {
  const selectedTabId = useUiStore(selectActivePanelTab);
  const setActivePanelTab = useUiStore((state) => state.setActivePanelTab);
  const issueCount = useProjectIssues().length;

  const tabs: readonly TabDefinition[] = [
    { id: "request-classes", label: "Request classes" },
    { id: "workload", label: "Workload" },
    { id: "validation", label: issueCount === 0 ? "Validation" : `Validation (${issueCount})` },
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
      label="Analysis sections"
    >
      {selectedTabId === "workload" ? <WorkloadEditorContainer /> : null}
      {selectedTabId === "validation" ? <ValidationPanelContainer /> : null}
      {selectedTabId === "request-classes" ? <RequestClassEditorContainer /> : null}
    </Tabs>
  );
}
