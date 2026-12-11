import { describeSchemaFields } from "@scalelab/application";
import { useMemo, useState } from "react";
import type { z } from "zod";
import { useI18n } from "../../i18n";
import { omitKey } from "./omit-key";
import { SchemaForm } from "./SchemaForm";
import { formatFieldValue, parseFieldText, pickFieldErrors } from "./schema-form-state";

interface ConfigFormContainerProps {
  readonly schema: z.ZodType;
  readonly values: Readonly<Record<string, unknown>>;
  /** Properties of the schema that are not shown. */
  readonly hiddenKeys?: readonly string[];
  /** Called with one valid change at a time. Invalid input never reaches it. */
  readonly onValidChange: (key: string, value: unknown) => void;
}

/**
 * Smart component: owns what the user is typing, validates it against the schema and reports
 * valid values. Invalid text stays in the input and is flagged until the field loses focus.
 */
export function ConfigFormContainer({
  schema,
  values,
  hiddenKeys = [],
  onValidChange,
}: ConfigFormContainerProps) {
  const { t } = useI18n();
  const allFields = useMemo(() => describeSchemaFields(schema), [schema]);
  const fields = allFields.filter((field) => !hiddenKeys.includes(field.key));
  // Text of the fields being edited. Fields not listed show the stored value.
  const [editingTexts, setEditingTexts] = useState<Readonly<Record<string, string>>>({});
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});

  const texts = Object.fromEntries(
    fields.map((field) => [
      field.key,
      editingTexts[field.key] ?? formatFieldValue(values[field.key]),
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
      setErrors((previous) => ({
        ...previous,
        [key]: t(parsed.error === "required" ? "form.error.required" : "form.error.notNumber"),
      }));
      return;
    }
    const validation = schema.safeParse({ ...values, [key]: parsed.value });
    if (!validation.success) {
      const fieldErrors = pickFieldErrors(validation.error.issues);
      setErrors((previous) => ({
        ...previous,
        [key]: fieldErrors[key] ?? t("form.error.invalid"),
      }));
      return;
    }
    setErrors((previous) => omitKey(previous, key));
    onValidChange(key, parsed.value);
  }

  function handleFieldBlur(key: string) {
    setEditingTexts((previous) => omitKey(previous, key));
    setErrors((previous) => omitKey(previous, key));
  }

  return (
    <SchemaForm
      fields={fields}
      texts={texts}
      errors={errors}
      onTextChange={handleTextChange}
      onFieldBlur={handleFieldBlur}
    />
  );
}
