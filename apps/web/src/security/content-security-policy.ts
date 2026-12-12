/**
 * The content security policy of the built application. ScaleLab has no backend: it loads its
 * own files, runs its own workers and talks to no other host, so the policy allows nothing else.
 *
 * - Scripts only from the page's own origin: no inline script, no `eval` of strings.
 * - Styles only from files; inline `style` attributes are allowed because React and the charts set
 *   element sizes and positions that way, and they cannot run code.
 * - Workers from the origin (the simulation runs in them), and images as data or blobs (the
 *   charts and the canvas draw to those).
 * - No `fetch`, WebSocket or form to any other host, no frames, no plugins, no `<base>`.
 */
export const CONTENT_SECURITY_POLICY_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'"],
  "style-src-attr": ["'unsafe-inline'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'"],
  "connect-src": ["'self'"],
  "worker-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'none'"],
  "frame-src": ["'none'"],
};

/** Directives that only apply when the policy is sent as a header, not in a `<meta>` tag. */
export const HEADER_ONLY_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  "frame-ancestors": ["'none'"],
};

function serialize(directives: Readonly<Record<string, readonly string[]>>): string {
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

/** The policy as the value of a `<meta http-equiv>` tag. */
export const CONTENT_SECURITY_POLICY_META = serialize(CONTENT_SECURITY_POLICY_DIRECTIVES);

/** The policy as the value of the `Content-Security-Policy` header of a server. */
export const CONTENT_SECURITY_POLICY_HEADER = serialize({
  ...CONTENT_SECURITY_POLICY_DIRECTIVES,
  ...HEADER_ONLY_DIRECTIVES,
});
