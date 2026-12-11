import type { SchemaField } from "@scalelab/application";
import { useId } from "react";

interface SchemaFormProps {
  readonly fields: readonly SchemaField[];
  /** What each input shows. */
  readonly texts: Readonly<Record<string, string>>;
  readonly errors: Readonly<Record<string, string>>;
  readonly onTextChange: (key: string, text: string) => void;
  readonly onFieldBlur: (key: string) => void;
}

const inputClassName =
  "w-full rounded-sm border border-border bg-surface px-2 py-1 text-content aria-[invalid=true]:border-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

interface FieldProps extends Omit<SchemaFormProps, "fields" | "texts" | "errors"> {
  readonly field: SchemaField;
  readonly text: string;
  readonly error: string | undefined;
}

function FormField({ field, text, error, onTextChange, onFieldBlur }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const label = field.unit === null ? field.label : `${field.label} (${field.unit})`;
  const sharedProps = {
    id,
    "aria-invalid": error !== undefined,
    "aria-describedby":
      [error === undefined ? null : errorId, field.isNullable ? hintId : null]
        .filter((value) => value !== null)
        .join(" ") || undefined,
    className: inputClassName,
    onBlur: () => {
      onFieldBlur(field.key);
    },
  } as const;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-content-muted">
        {label}
      </label>
      {field.kind === "enum" ? (
        <select
          {...sharedProps}
          value={text}
          onChange={(event) => {
            onTextChange(field.key, event.target.value);
          }}
        >
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : field.kind === "boolean" ? (
        <input
          {...sharedProps}
          type="checkbox"
          checked={text === "true"}
          onChange={(event) => {
            onTextChange(field.key, String(event.target.checked));
          }}
          className="size-4"
        />
      ) : (
        <input
          {...sharedProps}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(event) => {
            onTextChange(field.key, event.target.value);
          }}
        />
      )}
      {field.isNullable ? (
        <p id={hintId} className="text-xs text-content-muted">
          Leave empty for none.
        </p>
      ) : null}
      {error === undefined ? null : (
        <p id={errorId} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Renders inputs generated from a schema. Validation and persistence live in the container. */
export function SchemaForm({ fields, texts, errors, onTextChange, onFieldBlur }: SchemaFormProps) {
  if (fields.length === 0) {
    return <p className="text-content-muted">This component has no settings.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {fields.map((field) => (
        <FormField
          key={field.key}
          field={field}
          text={texts[field.key] ?? ""}
          error={errors[field.key]}
          onTextChange={onTextChange}
          onFieldBlur={onFieldBlur}
        />
      ))}
    </div>
  );
}
