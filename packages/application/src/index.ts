export * from "./component-registry";

// Domain vocabulary needed by packages that depend on `application` only (component catalog,
// persistence), as the architecture table in docs/PLANNING.md, section 2, defines.
export {
  architectureSchema,
  componentTypeIdSchema,
  createValidationErrorFromZod,
  hostResourcesSchema,
  InfrastructureError,
  portIdSchema,
  requestClassSchema,
  ValidationError,
} from "@scalelab/domain";
export * from "./graph-validation";
export * from "./project-draft";
export * from "./editor-commands";
export * from "./schema-fields";
export * from "./history";
export * from "./layout";
export * from "./project-repository";
export * from "./project-file-io";
export * from "./simulation-input";
export * from "./graph-patch";
export * from "./experiment";
export * from "./architecture-template";
