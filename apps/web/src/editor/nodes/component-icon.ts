import { PIXEL_ICONS, type PixelIconName } from "@scalelab/ui";

const FALLBACK_ICON: PixelIconName = "application-server";

function isPixelIconName(value: string): value is PixelIconName {
  return Object.hasOwn(PIXEL_ICONS, value);
}

/** The pixel icon of a component type; every component of the catalog has its own. */
export function componentIconName(componentType: string): PixelIconName {
  return isPixelIconName(componentType) ? componentType : FALLBACK_ICON;
}
