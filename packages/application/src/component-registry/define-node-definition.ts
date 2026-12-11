import { createValidationErrorFromZod, ValidationError } from "@scalelab/domain";
import type { NodeDefinition } from "./node-definition";

/**
 * Validates a definition once, at the point it is written, so that a broken definition fails
 * at startup instead of when a user drops the component on the canvas.
 *
 * @throws ValidationError when ports repeat or the default config violates the schema.
 */
export function defineNodeDefinition<TConfig extends Record<string, unknown>>(
  definition: NodeDefinition<TConfig>,
): NodeDefinition<TConfig> {
  const portIds = definition.ports.map((port) => port.id);
  const duplicatedPortId = portIds.find((portId, index) => portIds.indexOf(portId) !== index);
  if (duplicatedPortId !== undefined) {
    throw new ValidationError(
      `Component "${definition.type}" declares port "${duplicatedPortId}" more than once`,
      [{ code: "DUPLICATE_PORT", message: duplicatedPortId, path: ["ports"] }],
    );
  }

  if (definition.isSimulatable !== (definition.simulationModel !== undefined)) {
    throw new ValidationError(
      `Component "${definition.type}" must have a simulation model exactly when it is simulatable`,
      [{ code: "SIMULATION_MODEL_MISMATCH", message: definition.type, path: ["simulationModel"] }],
    );
  }

  const defaultConfigResult = definition.configSchema.safeParse(definition.defaultConfig);
  if (!defaultConfigResult.success) {
    throw createValidationErrorFromZod(
      `Component "${definition.type}" has a default config that its own schema rejects`,
      defaultConfigResult.error,
    );
  }

  return Object.freeze({ ...definition, ports: Object.freeze([...definition.ports]) });
}
