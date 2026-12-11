import type { ComponentCategory } from "@scalelab/application";

export interface PaletteItem {
  readonly type: string;
  readonly displayName: string;
  readonly description: string;
  readonly category: ComponentCategory;
  readonly isSimulatable: boolean;
}

/** `null` means every category. */
export type PaletteCategoryFilter = ComponentCategory | null;
