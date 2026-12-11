export type PersistenceStatus =
  | { readonly kind: "restoring" }
  | { readonly kind: "saved" }
  | { readonly kind: "saving" }
  | { readonly kind: "save-failed" }
  /** The previous project could not be read; a new project was started and a copy was kept. */
  | { readonly kind: "restore-failed" };
