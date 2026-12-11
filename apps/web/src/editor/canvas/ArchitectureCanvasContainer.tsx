import { useMemo } from "react";
import { componentRegistry } from "../component-registry";
import { selectArchitecture, selectNodePositions, useDocumentStore } from "../state/document-store";
import { ArchitectureCanvas } from "./ArchitectureCanvas";
import { mapArchitectureToFlowEdges, mapArchitectureToFlowNodes } from "./map-draft-to-flow";

export function ArchitectureCanvasContainer() {
  const architecture = useDocumentStore(selectArchitecture);
  const nodePositions = useDocumentStore(selectNodePositions);

  const nodes = useMemo(
    () => mapArchitectureToFlowNodes(architecture, nodePositions, componentRegistry),
    [architecture, nodePositions],
  );
  const edges = useMemo(() => mapArchitectureToFlowEdges(architecture), [architecture]);

  return <ArchitectureCanvas nodes={nodes} edges={edges} />;
}
