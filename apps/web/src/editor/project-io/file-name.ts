const FALLBACK_NAME = "project";
export const PROJECT_FILE_EXTENSION = ".scalelab.json";

/** Safe file name for an exported project: lowercase letters, digits and hyphens. */
export function createExportFileName(projectName: string): string {
  const slug = projectName
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug === "" ? FALLBACK_NAME : slug}${PROJECT_FILE_EXTENSION}`;
}
