import { assertFiniteNonNegative, type Brand } from "./brand";

export type Milliseconds = Brand<number, "Milliseconds">;
export type Seconds = Brand<number, "Seconds">;

const MILLISECONDS_PER_SECOND = 1000;

export function milliseconds(value: number): Milliseconds {
  assertFiniteNonNegative(value, "Duration in milliseconds");
  return value as Milliseconds;
}

export function seconds(value: number): Seconds {
  assertFiniteNonNegative(value, "Duration in seconds");
  return value as Seconds;
}

export function convertSecondsToMilliseconds(duration: Seconds): Milliseconds {
  return milliseconds(duration * MILLISECONDS_PER_SECOND);
}

export function convertMillisecondsToSeconds(duration: Milliseconds): Seconds {
  return seconds(duration / MILLISECONDS_PER_SECOND);
}
