import next from "@shopblok/config/eslint/next";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  ...next,
  // Files Payload writes (`payload generate:types`, `generate:importmap`, `migrate:create`): they
  // are committed but not ours to edit, and the CLI regenerates them.
  globalIgnores([
    "src/payload-types.ts",
    "src/app/(payload)/admin/importMap.js",
    "src/migrations/**",
    "public/admin-vendor/**",
  ]),
  // M9 T133 (ARCH-07) & T140 (SEC-22): `proxy-env.ts` is strictly for `proxy.ts` and its four
  // proxy helpers; server/RSC/route modules must import `"server-only"` `server-env.ts` (or
  // `env.ts`), and build/CLI files (`next.config.ts`, `payload.config.ts`) must import `env-shared.ts`.
  {
    files: ["**/*.{ts,tsx,js,mjs,cjs}"],
    ignores: [
      "src/proxy.ts",
      "src/lib/markets/proxy-market-map.ts",
      "src/lib/redirects/proxy-redirects.ts",
      "src/lib/security/proxy-staff-session.ts",
      "src/lib/security/static-csp.ts",
      "**/*.test.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/proxy-env",
                "**/proxy-env.*",
                "./proxy-env",
                "./proxy-env.*",
                "../proxy-env",
                "../proxy-env.*",
              ],
              message:
                "proxy-env.ts is restricted to proxy.ts and its helpers. Import server-env.ts (server code) or env-shared.ts (build/CLI).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx,js,mjs,cjs}", "src/app/**/*.{ts,tsx,js,mjs,cjs}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/proxy-env",
                "**/proxy-env.*",
                "./proxy-env",
                "./proxy-env.*",
                "../proxy-env",
                "../proxy-env.*",
              ],
              message:
                "proxy-env.ts is restricted to proxy.ts and its helpers. Import server-env.ts (server code) or env-shared.ts (build/CLI).",
            },
            {
              group: [
                "**/env-shared",
                "**/env-shared.*",
                "./env-shared",
                "./env-shared.*",
                "../env-shared",
                "../env-shared.*",
              ],
              message:
                "env-shared.ts lacks `server-only` and is restricted to build/CLI modules. Import server-env.ts (or env.ts) inside src/components and src/app.",
            },
          ],
        },
      ],
    },
  },
]);
