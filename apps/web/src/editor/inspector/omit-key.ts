/** Copy of a record without one key. */
export function omitKey<TValue>(
  record: Readonly<Record<string, TValue>>,
  key: string,
): Readonly<Record<string, TValue>> {
  return Object.fromEntries(Object.entries(record).filter(([entryKey]) => entryKey !== key));
}
