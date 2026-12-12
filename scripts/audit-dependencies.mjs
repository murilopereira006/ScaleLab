/**
 * Audits the dependencies of the workspace against the advisories of the npm registry, with the
 * audit that Bun itself has (`bun audit`). It fails when something at or above the level is
 * found, which is "high" unless the first argument says another one: low, moderate, high or
 * critical. It needs the network; with none, it says so and fails instead of passing in silence.
 *
 * Usage: bun scripts/audit-dependencies.mjs [level]
 */
import { spawnSync } from "node:child_process";

const LEVELS = ["low", "moderate", "high", "critical"];
const level = process.argv[2] ?? "high";
if (!LEVELS.includes(level)) {
  process.stderr.write(`Unknown level "${level}". Use one of: ${LEVELS.join(", ")}.\n`);
  process.exit(2);
}

const result = spawnSync("bun", ["audit", `--audit-level=${level}`], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);

if (result.error !== undefined) {
  process.stderr.write(`The audit could not run: ${result.error.message}\n`);
  process.exit(2);
}
if (result.status === 0) {
  process.stdout.write(
    `\nNo vulnerability at level "${level}" or above (audited ${new Date().toISOString().slice(0, 10)}).\n`,
  );
}
process.exit(result.status ?? 2);
