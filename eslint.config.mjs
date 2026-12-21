import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const uiImports = ["**/frontend/**", "**/app/**"];

export default defineConfig([
  ...next,
  ...typescript,
  {
    files: ["src/backend/**/*.{ts,tsx,mts,mjs}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: uiImports }],
    },
  },
  {
    files: ["src/shared/**/*.{ts,tsx,mts,mjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["server-only", "client-only"],
          patterns: [...uiImports, "**/backend/**", "node:*"],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
  ]),
]);
