import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { CONTENT_SECURITY_POLICY_META } from "./src/security/content-security-policy.ts";

/**
 * Puts the content security policy in the built page. The development server is left out: its
 * hot reload runs inline code that the policy forbids, and development is not what ships.
 */
function contentSecurityPolicy() {
  return {
    name: "scalelab-content-security-policy",
    apply: "build",
    transformIndexHtml(html) {
      const tag = `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY_META}" />`;
      return html.replace("<head>", `<head>\n    ${tag}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
});
