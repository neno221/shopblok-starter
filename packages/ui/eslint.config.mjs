import library from "@shopblok/config/eslint/library";
import react from "@shopblok/config/eslint/react";
import { defineConfig } from "eslint/config";

export default defineConfig([...library, ...react]);
