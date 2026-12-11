import reactLibrary from "@shopblok/config/eslint/react-library";

export default [
  ...reactLibrary,
  {
    // ARCH-01 (M9 T136): forbid value imports from the root `@shopblok/i18n` barrel in
    // production UI source so full message catalogs cannot leak into client bundles.
    // Use `@shopblok/i18n/format` or `@shopblok/i18n/address` (type-only root imports are fine).
    files: ["src/**/*.{ts,tsx,js,mjs,cjs}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/**/*.spec.{ts,tsx}", "src/test-support/**"],
    rules: {
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@shopblok/i18n",
              allowTypeImports: true,
              message:
                'Import formatters from "@shopblok/i18n/format" or address helpers from "@shopblok/i18n/address" instead of the root "@shopblok/i18n" barrel (type-only imports remain allowed).',
            },
            {
              name: "@shopblok/registry/contracts",
              allowTypeImports: true,
              message:
                'Import variant lists from "@shopblok/registry/variants" or form limits from "@shopblok/registry/form-limits" instead of value-importing "@shopblok/registry/contracts" (type-only imports remain allowed).',
            },
          ],
          patterns: [
            {
              group: ["@shopblok/fixtures", "@shopblok/fixtures/*"],
              message:
                'Do not import "@shopblok/fixtures" in production UI components; fixtures are dev/test-only (ARCH-02).',
            },
          ],
        },
      ],
    },
  },
];
