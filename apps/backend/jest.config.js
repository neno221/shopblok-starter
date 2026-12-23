const { loadEnv } = require("@medusajs/framework/utils");
loadEnv("test", process.cwd());

module.exports = {
  transform: {
    "^.+\\.[jt]s$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", decorators: true },
        },
        // Keep `import()` as it is (swc would turn it into `require`): the Meilisearch provider loads
        // its client, an ES module, that way, and Jest's ESM support (`--experimental-vm-modules`,
        // set by the test scripts) can load it only through `import()` (T94).
        module: { type: "commonjs", ignoreDynamic: true },
      },
    ],
  },
  // domutils 4 ships only as an ES module (audit of 2026-12-23, the override in pnpm-workspace.yaml).
  // The e-mails' React Email loads it through html-to-text > htmlparser2 10, whose CommonJS build
  // `require`s it at load time but never calls it on html-to-text's path (only `parseDocument`).
  // Node 22 loads it (`require` of an ES module); Jest 29 with `--experimental-vm-modules` refuses
  // ("Must use import to load ES Module"), so the tests get a stand-in that throws if anything calls
  // it. Drop this once nothing CommonJS that the tests load `require`s domutils.
  moduleNameMapper: {
    "^domutils$": "<rootDir>/integration-tests/domutils-stub.js",
  },
  testEnvironment: "node",
  moduleFileExtensions: ["js", "ts", "json"],
  modulePathIgnorePatterns: ["<rootDir>/dist/", "<rootDir>/.medusa/"],
  setupFiles: ["./integration-tests/setup.js"],
};

if (process.env.TEST_TYPE === "integration:http") {
  module.exports.testMatch = ["**/integration-tests/http/*.spec.[jt]s"];
  module.exports.setupFilesAfterEnv = ["./integration-tests/fresh-limits.js"];
} else if (process.env.TEST_TYPE === "integration:modules") {
  module.exports.testMatch = ["**/src/modules/*/__tests__/**/*.[jt]s"];
} else if (process.env.TEST_TYPE === "unit") {
  module.exports.testMatch = ["**/src/**/__tests__/**/*.unit.spec.[jt]s"];
}
