import { locateIssueSubject, validateProjectDraft, type IssueSubject } from "@scalelab/application";
import { useMemo } from "react";
import { translateIssue, useI18n } from "../../i18n";
import { componentRegistry } from "../component-registry";
import { selectDraft, useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { ValidationPanel, type ValidationIssueView } from "./ValidationPanel";

interface IssueEntry {
  readonly view: ValidationIssueView;
  readonly subject: IssueSubject | null;
}

/** Problems found in the current project, recalculated whenever it changes. */
export function useProjectIssues(): readonly IssueEntry[] {
  const i18n = useI18n();
  const draft = useDocumentStore(selectDraft);

  return useMemo(() => {
    const nameOf = (subject: IssueSubject | null): string | null => {
      if (subject === null) {
        return null;
      }
      switch (subject.kind) {
        case "node":
          return (
            draft.architecture.nodes.find((node) => node.id === subject.id)?.name ?? subject.id
          );
        case "edge":
          return i18n.t("validation.subject.edge");
        case "request-class":
          return (
            draft.requestClasses.find((requestClass) => requestClass.id === subject.id)?.name ??
            subject.id
          );
        case "workload":
          return i18n.t("validation.subject.workload");
      }
    };
    return validateProjectDraft(draft, componentRegistry).map((issue, index) => {
      const subject = locateIssueSubject(draft, issue);
      return {
        subject,
        view: {
          key: `${index}-${issue.code}`,
          message: translateIssue(issue, i18n),
          subjectLabel: nameOf(subject),
          isNavigable: subject !== null,
        },
      };
    });
  }, [draft, i18n]);
}

export function ValidationPanelContainer() {
  const entries = useProjectIssues();
  const selectNodes = useUiStore((state) => state.selectNodes);
  const selectEdge = useUiStore((state) => state.selectEdge);
  const selectRequestClass = useUiStore((state) => state.selectRequestClass);
  const setActivePanelTab = useUiStore((state) => state.setActivePanelTab);

  function goTo(key: string) {
    const subject = entries.find((entry) => entry.view.key === key)?.subject;
    if (subject === undefined || subject === null) {
      return;
    }
    switch (subject.kind) {
      case "node":
        selectNodes([subject.id]);
        break;
      case "edge":
        selectEdge(subject.id);
        break;
      case "request-class":
        selectRequestClass(subject.id);
        setActivePanelTab("request-classes");
        break;
      case "workload":
        setActivePanelTab("workload");
        break;
    }
  }

  return <ValidationPanel issues={entries.map((entry) => entry.view)} onGoToIssue={goTo} />;
}
