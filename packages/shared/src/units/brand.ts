declare const brandSymbol: unique symbol;

/** Nominal typing for primitives, so that milliseconds cannot be mixed up with seconds. */
export type Brand<TValue, TBrandName extends string> = TValue & {
  readonly [brandSymbol]: TBrandName;
};

export function assertFiniteNonNegative(value: number, quantityName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(
      `${quantityName} must be a finite, non-negative number, received ${value}`,
    );
  }
}
