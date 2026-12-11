import type { SchemaField } from "@scalelab/application";
import { useId } from "react";
import { useI18n } from "../../i18n";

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
  const { t, tOr } = useI18n();
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const fieldName = tOr(`field.${field.key}`, field.label);
  const label =
    field.unit === null
      ? fieldName
      : t("form.fieldLabel", { label: fieldName, unit: tOr(`unit.${field.unit}`, field.unit) });
  const sharedProps = {
    id,
    "aria-invalid": error !== undefined,
    "aria-describedby":
      [
        error === undefined ? null : errorId,
        field.isNullable || field.kind === "number-list" ? hintId : null,
      ]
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
              {tOr(`option.${option}`, option)}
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
      {field.isNullable || field.kind === "number-list" ? (
        <p id={hintId} className="text-xs text-content-muted">
          {t(field.kind === "number-list" ? "form.listHint" : "form.nullableHint")}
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
  const { t } = useI18n();

  if (fields.length === 0) {
    return <p className="text-content-muted">{t("form.noSettings")}</p>;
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
