import { LOG_LEVELS, type LogLevel, type SyntheticLogEntry } from "./contracts";

/** What to keep. */
export interface LogOptions {
  /** How many lines are kept; the oldest are dropped. */
  readonly capacity: number;
}

/** What to look for. Every field that is set narrows the result. */
export interface LogQuery {
  /** Lines of this level or a more serious one. */
  readonly minLevel?: LogLevel;
  readonly nodeId?: string;
  readonly code?: string;
  /** Text the message or the code contains, ignoring case. */
  readonly text?: string;
  readonly fromMs?: number;
  readonly toMs?: number;
  /** At most this many lines, the most recent ones. */
  readonly limit?: number;
}

export function assertValidLogOptions(options: LogOptions): void {
  if (!Number.isInteger(options.capacity) || options.capacity < 1) {
    throw new RangeError(`The log capacity must be a positive integer (got ${options.capacity}).`);
  }
}

function levelRank(level: LogLevel): number {
  return LOG_LEVELS.indexOf(level);
}

/**
 * The last lines of the synthetic log of a run, oldest first. Every line is made up by the
 * simulator (`synthetic: true`); none is output of a real system.
 */
export class LogBuffer {
  private readonly entries: SyntheticLogEntry[] = [];
  private nextId = 0;
  private total = 0;

  constructor(readonly capacity: number) {
    assertValidLogOptions({ capacity });
  }

  append(line: Omit<SyntheticLogEntry, "id" | "synthetic">): void {
    this.entries.push({ ...line, id: this.nextId, synthetic: true });
    this.nextId += 1;
    this.total += 1;
    if (this.entries.length > this.capacity) {
      this.entries.shift();
    }
  }

  /** Lines written since the start, kept or not. */
  get written(): number {
    return this.total;
  }

  get size(): number {
    return this.entries.length;
  }

  list(): readonly SyntheticLogEntry[] {
    return [...this.entries];
  }

  search(query: LogQuery = {}): readonly SyntheticLogEntry[] {
    return searchLogs(this.entries, query);
  }
}

/** Filters lines (for example the ones of a snapshot) the way {@link LogBuffer.search} does. */
export function searchLogs(
  entries: readonly SyntheticLogEntry[],
  query: LogQuery = {},
): readonly SyntheticLogEntry[] {
  const minRank = query.minLevel === undefined ? 0 : levelRank(query.minLevel);
  const text = query.text?.toLowerCase();
  const found = entries.filter(
    (entry) =>
      levelRank(entry.level) >= minRank &&
      (query.nodeId === undefined || entry.nodeId === query.nodeId) &&
      (query.code === undefined || entry.code === query.code) &&
      (query.fromMs === undefined || entry.atMs >= query.fromMs) &&
      (query.toMs === undefined || entry.atMs <= query.toMs) &&
      (text === undefined ||
        entry.message.toLowerCase().includes(text) ||
        entry.code.toLowerCase().includes(text)),
  );
  return query.limit === undefined || found.length <= query.limit
    ? found
    : found.slice(found.length - Math.max(0, query.limit));
}
