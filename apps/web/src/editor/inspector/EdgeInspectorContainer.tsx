import { createUpdateEdgeConnectionCommand } from "@scalelab/application";
import { edgeConnectionSchema, type Edge } from "@scalelab/domain";
import { useI18n } from "../../i18n";
import { requestDeleteEdge } from "../confirmations/delete-confirmations";
import { selectExecute, useDocumentStore } from "../state/document-store";
import { ConfigFormContainer } from "./ConfigFormContainer";

interface EdgeInspectorContainerProps {
  readonly edge: Edge;
  readonly sourceName: string;
  readonly targetName: string;
}

export function EdgeInspectorContainer({
  edge,
  sourceName,
  targetName,
}: EdgeInspectorContainerProps) {
  const i18n = useI18n();
  const execute = useDocumentStore(selectExecute);

  return (
    <div className="flex flex-col gap-4 px-4 pb-4 text-sm">
      <p className="text-content-muted">
        Connection from <strong className="text-content">{sourceName}</strong> to{" "}
        <strong className="text-content">{targetName}</strong>
      </p>
      <div>
        <button
          type="button"
          onClick={() => {
            requestDeleteEdge(edge.id, i18n);
          }}
          className="rounded-sm border border-danger bg-surface px-2 py-1 text-danger hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          Delete connection
        </button>
      </div>
      <ConfigFormContainer
        schema={edgeConnectionSchema}
        values={edge.connection}
        onValidChange={(key, value) => {
          execute(createUpdateEdgeConnectionCommand(edge.id, { [key]: value }));
        }}
      />
    </div>
  );
}
