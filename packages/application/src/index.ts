export * from "./component-registry";

// Domain vocabulary needed to author components. Re-exported because component packages
// depend on `application` only (see docs/PLANNING.md, section 2).
export { componentTypeIdSchema, hostResourcesSchema, portIdSchema } from "@scalelab/domain";
export * from "./graph-validation";
