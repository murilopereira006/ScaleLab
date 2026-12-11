import { ValidationError, type ComponentTypeId } from "@scalelab/domain";
import type { AnyNodeDefinition } from "./node-definition";

/** Holds the component definitions available to an editor or an engine. */
export class ComponentRegistry {
  private readonly definitionsByType = new Map<ComponentTypeId, AnyNodeDefinition>();

  /** @throws ValidationError when the type is already registered. */
  register(definition: AnyNodeDefinition): void {
    if (this.definitionsByType.has(definition.type)) {
      throw new ValidationError(`Component "${definition.type}" is already registered`, [
        { code: "DUPLICATE_COMPONENT_TYPE", message: definition.type, path: [] },
      ]);
    }
    this.definitionsByType.set(definition.type, definition);
  }

  has(type: ComponentTypeId): boolean {
    return this.definitionsByType.has(type);
  }

  get(type: ComponentTypeId): AnyNodeDefinition | undefined {
    return this.definitionsByType.get(type);
  }

  /** @throws ValidationError when the type is unknown. */
  require(type: ComponentTypeId): AnyNodeDefinition {
    const definition = this.definitionsByType.get(type);
    if (definition === undefined) {
      throw new ValidationError(`Unknown component type "${type}"`, [
        { code: "UNKNOWN_COMPONENT_TYPE", message: type, path: [] },
      ]);
    }
    return definition;
  }

  list(): readonly AnyNodeDefinition[] {
    return [...this.definitionsByType.values()];
  }
}
