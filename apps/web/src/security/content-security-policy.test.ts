import { describe, expect, it } from "vitest";
import {
  CONTENT_SECURITY_POLICY_DIRECTIVES,
  CONTENT_SECURITY_POLICY_HEADER,
  CONTENT_SECURITY_POLICY_META,
} from "./content-security-policy";

describe("content security policy", () => {
  it("allows scripts only from the page's own origin, with no inline code and no eval", () => {
    expect(CONTENT_SECURITY_POLICY_DIRECTIVES["script-src"]).toEqual(["'self'"]);
    expect(CONTENT_SECURITY_POLICY_META).not.toContain("unsafe-eval");
    expect(CONTENT_SECURITY_POLICY_META).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it("allows no connection to any other host, no frames, no plugins and no <base>", () => {
    expect(CONTENT_SECURITY_POLICY_META).toContain("connect-src 'self'");
    expect(CONTENT_SECURITY_POLICY_META).toContain("frame-src 'none'");
    expect(CONTENT_SECURITY_POLICY_META).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY_META).toContain("base-uri 'none'");
    expect(CONTENT_SECURITY_POLICY_META).not.toMatch(/https?:|\*/);
  });

  it("keeps inline styles to attributes, not to style elements", () => {
    expect(CONTENT_SECURITY_POLICY_META).toContain("style-src 'self';");
    expect(CONTENT_SECURITY_POLICY_META).toContain("style-src-attr 'unsafe-inline'");
  });

  it("adds frame-ancestors only for a header, because a <meta> tag ignores it", () => {
    expect(CONTENT_SECURITY_POLICY_META).not.toContain("frame-ancestors");
    expect(CONTENT_SECURITY_POLICY_HEADER).toContain("frame-ancestors 'none'");
  });
});
