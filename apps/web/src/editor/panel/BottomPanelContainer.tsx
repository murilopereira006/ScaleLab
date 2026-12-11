import { useState } from "react";
import { RequestClassEditorContainer } from "../request-classes/RequestClassEditorContainer";
import { WorkloadEditorContainer } from "../workload/WorkloadEditorContainer";
import { Tabs, type TabDefinition } from "./Tabs";

const TABS: readonly TabDefinition[] = [
  { id: "request-classes", label: "Request classes" },
  { id: "workload", label: "Workload" },
];

export function BottomPanelContainer() {
  const [selectedTabId, setSelectedTabId] = useState(TABS[0]?.id ?? "");

  return (
    <Tabs
      tabs={TABS}
      selectedTabId={selectedTabId}
      onSelectTab={setSelectedTabId}
      label="Analysis sections"
    >
      {selectedTabId === "workload" ? <WorkloadEditorContainer /> : <RequestClassEditorContainer />}
    </Tabs>
  );
}
