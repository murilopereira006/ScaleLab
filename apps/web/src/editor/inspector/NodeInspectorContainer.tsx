import {
  createRenameNodeCommand,
  createUpdateNodeConfigCommand,
  describeSchemaFields,
  type AnyNodeDefinition,
} from "@scalelab/application";
import type { Node } from "@scalelab/domain";
import { useId, useMemo, useState } from "react";
import { selectExecute, useDocumentStore } from "../state/document-store";
import { omitKey } from "./omit-key";
import { SchemaForm } from "./SchemaForm";
import { formatFieldValue, parseFieldText, pickFieldErrors } from "./schema-form-state";

interface NodeInspectorContainerProps {
  readonly node: Node;
  readonly definition: AnyNodeDefinition;
}

/**
 * Smart component: owns what the user is typing, validates it against the component schema
 * and applies valid values to the document. Invalid text stays in the input and is flagged.
 */
export function NodeInspectorContainer({ node, definition }: NodeInspectorContainerProps) {
  const execute = useDocumentStore(selectExecute);
  const nameId = useId();
  const fields = useMemo(() => describeSchemaFields(definition.configSchema), [definition]);
  // Text of the fields being edited. Fields not listed show the stored value.
  const [editingTexts, setEditingTexts] = useState<Readonly<Record<string, string>>>({});
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});

  const texts = Object.fromEntries(
    fields.map((field) => [
      field.key,
      editingTexts[field.key] ?? formatFieldValue(node.config[field.key]),
    ]),
  );

  function handleTextChange(key: string, text: string) {
    setEditingTexts((previous) => ({ ...previous, [key]: text }));
    const field = fields.find((candidate) => candidate.key === key);
    if (field === undefined) {
      return;
    }

    const parsed = parseFieldText(field, text);
    if (!parsed.isValid) {
      setErrors((previous) => ({ ...previous, [key]: parsed.message }));
      return;
    }
    const candidate = { ...node.config, [key]: parsed.value };
    const validation = definition.configSchema.safeParse(candidate);
    if (!validation.success) {
      const fieldErrors = pickFieldErrors(validation.error.issues);
      setErrors((previous) => ({ ...previous, [key]: fieldErrors[key] ?? "Invalid value." }));
      return;
    }
    setErrors((previous) => omitKey(previous, key));
    execute(createUpdateNodeConfigCommand([node.id], { [key]: parsed.value }));
  }

  function handleFieldBlur(key: string) {
    setEditingTexts((previous) => omitKey(previous, key));
    setErrors((previous) => omitKey(previous, key));
  }

  return (
    <div className="flex flex-col gap-4 px-4 pb-4 text-sm">
      <div className="flex flex-col gap-1">
        <label htmlFor={nameId} className="text-content-muted">
          Name
        </label>
        <input
          id={nameId}
          type="text"
          value={node.name}
          onChange={(event) => {
            if (event.target.value.trim() !== "") {
              execute(createRenameNodeCommand(node.id, event.target.value));
            }
          }}
          className="w-full rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        />
        <p className="text-xs text-content-muted">{definition.displayName}</p>
      </div>
      <SchemaForm
        fields={fields}
        texts={texts}
        errors={errors}
        onTextChange={handleTextChange}
        onFieldBlur={handleFieldBlur}
      />
    </div>
  );
}
