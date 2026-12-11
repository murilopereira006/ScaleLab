import { selectDraft, useDocumentStore } from "../state/document-store";
import { PreviewPanel } from "./PreviewPanel";
import { selectPreview, usePreviewStore } from "./preview-store";

export function PreviewPanelContainer() {
  const preview = usePreviewStore(selectPreview);
  const draft = useDocumentStore(selectDraft);

  return (
    <PreviewPanel
      preview={preview}
      nameOfNode={(nodeId) =>
        draft.architecture.nodes.find((node) => node.id === nodeId)?.name ?? nodeId
      }
      nameOfClass={(classId) =>
        draft.requestClasses.find((entry) => entry.id === classId)?.name ?? classId
      }
    />
  );
}
