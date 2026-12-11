import type { ComponentCategory } from "@scalelab/application";

export interface PaletteItem {
  readonly type: string;
  readonly displayName: string;
  readonly description: string;
  readonly category: ComponentCategory;
  readonly isSimulatable: boolean;
  /** Engines that have a model for the component, in the order shown. */
  readonly engines: readonly ("analytical" | "discrete-event")[];
}

/** `null` means every category. */
export type PaletteCategoryFilter = ComponentCategory | null;
