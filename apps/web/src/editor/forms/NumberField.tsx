import { useId, useState } from "react";
import { useI18n } from "../../i18n";

interface NumberFieldProps {
  readonly label: string;
  readonly unit?: string;
  readonly value: number;
  readonly minimum?: number;
  readonly isMinimumExclusive?: boolean;
  readonly isInteger?: boolean;
  /** Called only with values that satisfy the constraints. */
  readonly onCommit: (value: number) => void;
}

type NumberFieldError =
  | { readonly kind: "not-a-number" }
  | { readonly kind: "not-an-integer" }
  | { readonly kind: "greater-than"; readonly minimum: number }
  | { readonly kind: "at-least"; readonly minimum: number };

function validate(
  text: string,
  {
    minimum,
    isMinimumExclusive = false,
    isInteger = false,
  }: Pick<NumberFieldProps, "minimum" | "isMinimumExclusive" | "isInteger">,
): { value: number } | { error: NumberFieldError } {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value)) {
    return { error: { kind: "not-a-number" } };
  }
  if (isInteger && !Number.isInteger(value)) {
    return { error: { kind: "not-an-integer" } };
  }
  if (minimum !== undefined && (isMinimumExclusive ? value <= minimum : value < minimum)) {
    return { error: { kind: isMinimumExclusive ? "greater-than" : "at-least", minimum } };
  }
  return { value };
}

/**
 * Numeric input that keeps what the user types while the field is focused, so partial input
 * such as "1." is not rewritten, and reports only valid numbers.
 */
export function NumberField({
  label,
  unit,
  value,
  minimum,
  isMinimumExclusive,
  isInteger,
  onCommit,
}: NumberFieldProps) {
  const { t, tOr, formatNumber } = useI18n();
  const id = useId();
  const errorId = `${id}-error`;
  const [editingText, setEditingText] = useState<string | null>(null);
  const [error, setError] = useState<NumberFieldError | null>(null);
  const constraints = {
    ...(minimum === undefined ? {} : { minimum }),
    ...(isMinimumExclusive === undefined ? {} : { isMinimumExclusive }),
    ...(isInteger === undefined ? {} : { isInteger }),
  };

  function describeError(failure: NumberFieldError): string {
    switch (failure.kind) {
      case "not-a-number":
        return t("numberField.error.notNumber");
      case "not-an-integer":
        return t("numberField.error.notInteger");
      case "greater-than":
        return t("numberField.error.greaterThan", { minimum: formatNumber(failure.minimum) });
      case "at-least":
        return t("numberField.error.atLeast", { minimum: formatNumber(failure.minimum) });
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-content-muted">
        {unit === undefined
          ? label
          : t("numberField.label", { label, unit: tOr(`unit.${unit}`, unit) })}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={editingText ?? String(value)}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : errorId}
        onChange={(event) => {
          const { value: text } = event.target;
          setEditingText(text);
          const result = validate(text, constraints);
          if ("error" in result) {
            setError(result.error);
            return;
          }
          setError(null);
          onCommit(result.value);
        }}
        onBlur={() => {
          setEditingText(null);
          setError(null);
        }}
        className="w-full rounded-sm border border-border bg-surface px-2 py-1 text-content aria-[invalid=true]:border-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      />
      {error === null ? null : (
        <p id={errorId} className="text-xs text-danger">
          {describeError(error)}
        </p>
      )}
    </div>
  );
}
