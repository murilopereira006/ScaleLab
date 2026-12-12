/**
 * Limits for files imported from outside. They bound the work done on untrusted input and
 * keep the editor responsive. They are generous for the intended use: teaching diagrams.
 */
export const PROJECT_FILE_LIMITS = {
  /** Size of the file text, in characters (never less than its size in bytes divided by four). */
  maxFileCharacters: 5 * 1024 * 1024,
  maxNodes: 500,
  maxEdges: 2000,
  maxRequestClasses: 100,
  maxStepsPerRequestClass: 100,
  maxInterventions: 1000,
} as const;

/**
 * Limits on the shape of the JSON of an imported file, checked before the file is read as a
 * project. A project file is a shallow document, so these are far above what any real one needs.
 */
export const UNTRUSTED_JSON_LIMITS = {
  /** Levels of arrays and objects inside one another. */
  maxDepth: 24,
  /** Values (of every kind) in the whole document: bounds the work of every later step. */
  maxValues: 400_000,
  /** Characters of one text, such as a name. */
  maxStringLength: 20_000,
} as const;

/** Keys that change how a JavaScript object behaves: a project file has no use for them. */
export const FORBIDDEN_JSON_KEYS: readonly string[] = ["__proto__", "constructor", "prototype"];
