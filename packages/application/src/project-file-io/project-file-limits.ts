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
