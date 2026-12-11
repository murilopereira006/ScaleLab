type TokenMap = ReadonlyMap<string, string>;

const DECLARATION_PATTERN = /(--sl-[\w-]+)\s*:\s*([^;]+);/g;
const VARIABLE_REFERENCE_PATTERN = /^var\((--sl-[\w-]+)\)$/;

function extractBlock(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) {
    throw new Error(`Selector "${selector}" was not found in the token stylesheet`);
  }
  const end = css.indexOf("\n}", start);
  return css.slice(start, end);
}

function parseDeclarations(block: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const [, name, value] of block.matchAll(DECLARATION_PATTERN)) {
    if (name !== undefined && value !== undefined) {
      declarations.set(name, value.trim());
    }
  }
  return declarations;
}

function resolveValue(value: string, tokens: TokenMap): string {
  const reference = VARIABLE_REFERENCE_PATTERN.exec(value)?.[1];
  if (reference === undefined) {
    return value;
  }
  const referenced = tokens.get(reference);
  if (referenced === undefined) {
    throw new Error(`Token "${reference}" is referenced but not declared`);
  }
  return resolveValue(referenced, tokens);
}

/**
 * Resolves the semantic color tokens of a theme to concrete values.
 * The dark theme inherits every token it does not override from `:root`.
 */
export function resolveThemeTokens(
  css: string,
  theme: "light" | "dark",
): ReadonlyMap<string, string> {
  const baseTokens = parseDeclarations(extractBlock(css, ":root"));
  const themeTokens =
    theme === "dark"
      ? new Map([
          ...baseTokens,
          ...parseDeclarations(extractBlock(css, ':root[data-theme="dark"]')),
        ])
      : baseTokens;

  return new Map([...themeTokens].map(([name, value]) => [name, resolveValue(value, themeTokens)]));
}
