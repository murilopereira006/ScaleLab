/** The part of Bun's JavaScriptCore module that the benchmarks use. */
declare module "bun:jsc" {
  export function heapStats(): { readonly objectCount: number };
}
