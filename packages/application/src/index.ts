export * from "./component-registry";
// Re-exported so component packages, which may depend on `application` only, can name query costs.
export { QUERY_TYPES, type QueryType } from "@scalelab/domain";
