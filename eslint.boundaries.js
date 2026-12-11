import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importX from "eslint-plugin-import-x";

/**
 * Allowed workspace dependencies per package, mirroring the architecture table in
 * docs/PLANNING.md (section 2). Dependencies always point inwards.
 * Packages that do not exist yet are listed so the rules are in place when they are created.
 */
const ALLOWED_WORKSPACE_DEPENDENCIES = {
  shared: [],
  domain: ["shared"],
  application: ["domain", "simulation-core"],
  "simulation-core": ["domain", "shared"],
  "analytical-engine": ["simulation-core"],
  "des-engine": ["simulation-core"],
  "hybrid-engine": ["analytical-engine", "des-engine", "simulation-core"],
  "component-catalog": ["application"],
  "cost-estimator": ["domain"],
  advisor: ["application"],
  persistence: ["application"],
  education: ["application"],
};

/** Packages that hold framework-free logic and must never touch React or the browser. */
const FRAMEWORK_FREE_PACKAGES = Object.keys(ALLOWED_WORKSPACE_DEPENDENCIES);

const UI_LIBRARIES = ["react", "react-dom", "react/*", "react-dom/*", "@xyflow/*", "zustand"];
const BROWSER_GLOBALS = [
  "window",
  "document",
  "navigator",
  "location",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "fetch",
  "Worker",
  "self",
  "requestAnimationFrame",
  "alert",
].map((name) => ({
  name,
  message: "Engine and domain packages must not depend on browser APIs.",
}));

function createBoundaryConfig(packageName) {
  const allowed = new Set(ALLOWED_WORKSPACE_DEPENDENCIES[packageName]);
  const forbiddenWorkspacePackages = [...FRAMEWORK_FREE_PACKAGES, "ui"]
    .filter((other) => other !== packageName && !allowed.has(other))
    .map((other) => `@scalelab/${other}`);

  return {
    files: [`packages/${packageName}/**/*.{ts,tsx}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...UI_LIBRARIES.map((name) => ({
              name,
              message: `"${packageName}" must stay free of UI frameworks.`,
            })),
            ...forbiddenWorkspacePackages.map((name) => ({
              name,
              message: `"${packageName}" is not allowed to depend on ${name}. See docs/PLANNING.md section 2.`,
            })),
          ],
          patterns: [
            {
              group: [
                "@scalelab/ui/*",
                "@scalelab/web/*",
                ...UI_LIBRARIES.filter((n) => n.endsWith("/*")),
              ],
              message: "Inner layers cannot reach into outer layers.",
            },
            ...forbiddenWorkspacePackages.map((name) => ({
              group: [`${name}/*`],
              message: `"${packageName}" is not allowed to depend on ${name}.`,
            })),
          ],
        },
      ],
      "no-restricted-globals": ["error", ...BROWSER_GLOBALS],
    },
  };
}

export const importBoundaryConfigs = [
  importX.flatConfigs.typescript,
  {
    settings: {
      "import-x/resolver-next": [createTypeScriptImportResolver({ alwaysTryTypes: true })],
    },
    rules: {
      "import-x/no-cycle": "error",
      "import-x/no-self-import": "error",
    },
  },
  ...FRAMEWORK_FREE_PACKAGES.map(createBoundaryConfig),
];
