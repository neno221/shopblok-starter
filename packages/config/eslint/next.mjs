// ESLint preset for the Next.js storefront: eslint-config-next (core-web-vitals and typescript),
// as in the Next ESLint docs, with the base preset and full jsx-a11y rules at error on top.
import { defineConfig } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import base from "./base.mjs";
import { jsxA11yRules, jsxA11ySettings } from "./react.mjs";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Last, because eslint-config-next/typescript sets some typescript-eslint rules to warnings
  // (no-unused-vars, no-unused-expressions) and eslint-config-next only turns on six jsx-a11y
  // rules as warnings. Reuse the jsx-a11y plugin already registered by eslint-config-next so
  // ESLint 9 flat config does not see a duplicate plugin definition.
  ...base,
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    settings: jsxA11ySettings,
    rules: jsxA11yRules,
  },
]);
