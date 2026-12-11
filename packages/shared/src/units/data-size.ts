import { assertFiniteNonNegative, type Brand } from "./brand";

export type Bytes = Brand<number, "Bytes">;

/** Binary multiples (powers of 1024), as used for memory and storage capacity. */
export const BYTES_PER_KIBIBYTE = 1024;
export const BYTES_PER_MEBIBYTE = BYTES_PER_KIBIBYTE ** 2;
export const BYTES_PER_GIBIBYTE = BYTES_PER_KIBIBYTE ** 3;

export function bytes(value: number): Bytes {
  assertFiniteNonNegative(value, "Size in bytes");
  return value as Bytes;
}

export function kibibytes(value: number): Bytes {
  return bytes(value * BYTES_PER_KIBIBYTE);
}

export function mebibytes(value: number): Bytes {
  return bytes(value * BYTES_PER_MEBIBYTE);
}

export function gibibytes(value: number): Bytes {
  return bytes(value * BYTES_PER_GIBIBYTE);
}

export function convertBytesToMebibytes(size: Bytes): number {
  return size / BYTES_PER_MEBIBYTE;
}

export function convertBytesToGibibytes(size: Bytes): number {
  return size / BYTES_PER_GIBIBYTE;
}
