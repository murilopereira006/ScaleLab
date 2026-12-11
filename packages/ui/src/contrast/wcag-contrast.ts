const HEX_COLOR_PATTERN = /^#([0-9a-f]{6})$/i;

function toLinearChannel(channel8Bit: number): number {
  const normalized = channel8Bit / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance as defined by WCAG 2.2 for a `#rrggbb` color. */
export function calculateRelativeLuminance(hexColor: string): number {
  const match = HEX_COLOR_PATTERN.exec(hexColor);
  const digits = match?.[1];
  if (digits === undefined) {
    throw new TypeError(`Expected a #rrggbb color, received "${hexColor}"`);
  }

  const red = toLinearChannel(Number.parseInt(digits.slice(0, 2), 16));
  const green = toLinearChannel(Number.parseInt(digits.slice(2, 4), 16));
  const blue = toLinearChannel(Number.parseInt(digits.slice(4, 6), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Contrast ratio between two `#rrggbb` colors, from 1 (identical) to 21. */
export function calculateContrastRatio(firstHexColor: string, secondHexColor: string): number {
  const firstLuminance = calculateRelativeLuminance(firstHexColor);
  const secondLuminance = calculateRelativeLuminance(secondHexColor);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}
