// React / JSX accessibility ESLint preset (flat config): eslint-plugin-jsx-a11y's recommended
// ruleset with every active rule at "error", plus component mappings for custom controls.
import { defineConfig } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";

function errorLevel(rule) {
  if (rule === "warn" || rule === 1) return "error";
  if (Array.isArray(rule) && (rule[0] === "warn" || rule[0] === 1))
    return ["error", ...rule.slice(1)];
  return rule;
}

export const jsxA11ySettings = {
  "jsx-a11y": {
    components: {
      Image: "img",
      Link: "a",
      Button: "button",
      IconButton: "button",
      Input: "input",
      Textarea: "textarea",
      NativeSelect: "select",
    },
  },
};

export const jsxA11yRules = {
  ...Object.fromEntries(
    Object.entries(jsxA11y.flatConfigs.recommended.rules).map(([name, rule]) => [
      name,
      errorLevel(rule),
    ]),
  ),
  // Safari VoiceOver strips list semantics when CSS sets list-style: none, so `role="list"` on
  // <ul>/<ol> is an intentional accessibility safeguard rather than redundant.
  "jsx-a11y/no-redundant-roles": ["error", { ul: ["list"], ol: ["list"] }],
  // Custom components (e.g. FormErrorSummary) may accept an `autoFocus` control prop that manages
  // focus programmatically rather than emitting the DOM autofocus attribute.
  "jsx-a11y/no-autofocus": ["error", { ignoreNonDOM: true }],
  // Allow keyboard-scrollable named regions (`role="region" tabIndex={0}`) required by WCAG 2.1.1
  // and axe's `scrollable-region-focusable` rule, alongside `tabpanel`.
  "jsx-a11y/no-noninteractive-tabindex": [
    "error",
    {
      tags: [],
      roles: ["tabpanel", "region"],
      allowExpressionValues: true,
    },
  ],
};

export default defineConfig([
  {
    ...jsxA11y.flatConfigs.recommended,
    settings: jsxA11ySettings,
    rules: jsxA11yRules,
  },
]);
