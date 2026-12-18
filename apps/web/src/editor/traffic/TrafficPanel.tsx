import { lazy } from "react";
import { useI18n } from "../../i18n";
import { RequestClassEditorContainer } from "../request-classes/RequestClassEditorContainer";

const WorkloadEditorContainer = lazy(() =>
  import("../workload/WorkloadEditorContainer").then((module) => ({
    default: module.WorkloadEditorContainer,
  })),
);

/**
 * Everything about the traffic in one place: the kinds of request and the path each takes
 * (request classes), and how many arrive over time (the workload).
 */
export function TrafficPanel() {
  const { t } = useI18n();

  return (
    <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-labelledby="traffic-request-classes" className="min-w-0">
        <h3 id="traffic-request-classes" className="label-mono px-4 pt-3 text-content-muted">
          {t("panel.tab.requestClasses")}
        </h3>
        <RequestClassEditorContainer />
      </section>
      <section aria-labelledby="traffic-workload" className="min-w-0">
        <h3 id="traffic-workload" className="label-mono px-4 pt-3 text-content-muted">
          {t("panel.tab.workload")}
        </h3>
        <WorkloadEditorContainer />
      </section>
    </div>
  );
}
