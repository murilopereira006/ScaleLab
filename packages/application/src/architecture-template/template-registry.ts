import { ValidationError } from "@scalelab/domain";
import type { ArchitectureTemplate } from "./architecture-template";

/**
 * The templates ScaleLab knows, by id and version. A template is registered once: registering the
 * same id and version again is a mistake, and a new version of a template has to be higher than
 * the ones before it, so that "the latest" is never a matter of order.
 */
export class TemplateRegistry {
  private readonly templates = new Map<string, ArchitectureTemplate[]>();

  register(template: ArchitectureTemplate): void {
    const versions = this.templates.get(template.id) ?? [];
    const latest = versions.at(-1);
    if (latest !== undefined && template.version <= latest.version) {
      throw new ValidationError(
        `Template "${template.id}" version ${String(template.version)} is not newer than version ${String(latest.version)}`,
        [
          {
            code: "DUPLICATE_ID",
            message: `Template "${template.id}" version ${String(template.version)} is already registered or older than the latest`,
            path: ["templates", template.id],
          },
        ],
      );
    }
    this.templates.set(template.id, [...versions, template]);
  }

  /** A version of a template, or its latest when none is asked for. */
  get(id: string, version?: number): ArchitectureTemplate | undefined {
    const versions = this.templates.get(id) ?? [];
    return version === undefined ? versions.at(-1) : versions.find((t) => t.version === version);
  }

  /** The latest version of every template, in the order they were first registered. */
  list(): readonly ArchitectureTemplate[] {
    return [...this.templates.values()].flatMap((versions) => {
      const latest = versions.at(-1);
      return latest === undefined ? [] : [latest];
    });
  }

  /** Every version of a template, oldest first. */
  versionsOf(id: string): readonly ArchitectureTemplate[] {
    return this.templates.get(id) ?? [];
  }
}
