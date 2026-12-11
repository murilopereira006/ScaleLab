import { createUpdateEdgeConnectionCommand } from "@scalelab/application";
import { edgeConnectionSchema, type Edge } from "@scalelab/domain";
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
  const execute = useDocumentStore(selectExecute);

  return (
    <div className="flex flex-col gap-4 px-4 pb-4 text-sm">
      <p className="text-content-muted">
        Connection from <strong className="text-content">{sourceName}</strong> to{" "}
        <strong className="text-content">{targetName}</strong>
      </p>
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
