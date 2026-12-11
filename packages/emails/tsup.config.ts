import { defineConfig } from "tsup";

// D121: CommonJS for the backend (Medusa runs CommonJS) and ESM for the storefront, with their
// types. React and React Email stay outside the bundle (dependencies and peerDependencies are
// external by default). Turbo's `^build` / task graph builds it before each consumer's tasks,
// `bootstrap` and CI build it before direct non-turbo invocations, and `dev` watches it without
// emptying `dist/` first so a running app never finds it missing.
export default defineConfig((options) => ({
  entry: ["src/index.ts", "src/defaults.ts"],
  format: ["cjs", "esm"],
  dts: true,
  clean: !options.watch,
  target: "node22",
  platform: "node",
  sourcemap: false,
}));
