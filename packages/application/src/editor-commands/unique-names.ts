/** Smallest `base-n` (n starting at 1) that is not already taken. Deterministic and readable. */
export function createUniqueId(base: string, existingIds: readonly string[]): string {
  const taken = new Set(existingIds);
  let counter = 1;
  while (taken.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

/** Smallest `Base n` (n starting at 1) that is not already used as a display name. */
export function createUniqueName(base: string, existingNames: readonly string[]): string {
  const taken = new Set(existingNames);
  let counter = 1;
  while (taken.has(`${base} ${counter}`)) {
    counter += 1;
  }
  return `${base} ${counter}`;
}
