/**
 * Restricts a number to the inclusive range [minimum, maximum].
 *
 * @throws RangeError when the range is inverted or any argument is NaN.
 */
export function clamp(value: number, minimum: number, maximum: number): number {
  if (Number.isNaN(value) || Number.isNaN(minimum) || Number.isNaN(maximum)) {
    throw new RangeError("clamp does not accept NaN");
  }
  if (minimum > maximum) {
    throw new RangeError(`Invalid range: minimum ${minimum} is greater than maximum ${maximum}`);
  }
  return Math.min(Math.max(value, minimum), maximum);
}
