import { readFileSync, writeFileSync } from "node:fs";
import { CONTENT_SECURITY_POLICY_HEADER } from "../apps/web/src/security/content-security-policy.ts";

/**
 * Writes the configuration of the web server of the container: the template in `docker/` with the
 * content security policy of the application filled in. Usage:
 * `bun scripts/render-nginx-conf.mjs docker/nginx.conf.template out/default.conf`.
 */
const [templatePath, outputPath] = process.argv.slice(2);
if (templatePath === undefined || outputPath === undefined) {
  throw new Error("Usage: bun scripts/render-nginx-conf.mjs <template> <output>");
}
const template = readFileSync(templatePath, "utf8");
if (!template.includes("__CONTENT_SECURITY_POLICY__")) {
  throw new Error("The template has no place for the content security policy.");
}
writeFileSync(
  outputPath,
  template.replaceAll("__CONTENT_SECURITY_POLICY__", CONTENT_SECURITY_POLICY_HEADER),
);
