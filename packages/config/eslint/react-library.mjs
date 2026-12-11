// ESLint preset for shared React component libraries (`packages/ui`, M9 T139 DEP-06):
// builds on the library preset with `react-hooks` and `jsx-a11y` recommended rules.
import { defineConfig } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import library from "./library.mjs";

export default defineConfig([
  ...library,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    rules: {
      // Tailwind's `list-none` removes implicit list semantics in Safari/VoiceOver unless
      // `role="list"` is kept on `<ul>`/`<ol>`. Keep `no-redundant-roles` strict for all others.
      "jsx-a11y/no-redundant-roles": ["error", { ul: ["list"], ol: ["list"] }],
    },
  },
]);
