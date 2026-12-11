import { useId, useState } from "react";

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

function validate(
  text: string,
  {
    minimum,
    isMinimumExclusive = false,
    isInteger = false,
  }: Pick<NumberFieldProps, "minimum" | "isMinimumExclusive" | "isInteger">,
): { value: number } | { message: string } {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value)) {
    return { message: "Enter a number." };
  }
  if (isInteger && !Number.isInteger(value)) {
    return { message: "Enter a whole number." };
  }
  if (minimum !== undefined && (isMinimumExclusive ? value <= minimum : value < minimum)) {
    return {
      message: isMinimumExclusive
        ? `Must be greater than ${minimum}.`
        : `Must be at least ${minimum}.`,
    };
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
  const id = useId();
  const errorId = `${id}-error`;
  const [editingText, setEditingText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const constraints = {
    ...(minimum === undefined ? {} : { minimum }),
    ...(isMinimumExclusive === undefined ? {} : { isMinimumExclusive }),
    ...(isInteger === undefined ? {} : { isInteger }),
  };

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-content-muted">
        {unit === undefined ? label : `${label} (${unit})`}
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
          if ("message" in result) {
            setError(result.message);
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
          {error}
        </p>
      )}
    </div>
  );
}
