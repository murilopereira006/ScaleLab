/**
 * Marks a code path that must be unreachable. Used in the `default` branch of
 * switches over discriminated unions so the compiler reports missing cases.
 */
export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}
