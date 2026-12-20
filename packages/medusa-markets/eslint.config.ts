import { defineConfig } from "eslint/config";
import medusa from "@medusajs/eslint-plugin";
import react from "@shopblok/config/eslint/react";

export default defineConfig([
  ...medusa.configs.recommended,
  ...react.map((config) => ({
    ...config,
    files: ["src/admin/**/*.tsx"],
  })),
]);
