// M9 T140 (LOG-20, SEC-10): copies one key from a source `.env` file into a target `.env` file
// using `mergeEnv` instead of `sed`, so values containing `|`, `&`, `\`, `$`, or quotes are never
// corrupted or interpreted by a shell. Prints no secret values.
//
//   node scripts/sync-env-key.ts <from-file> <to-file> <KEY>
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { getEnvValue, mergeEnv } from "./lib/env-file.ts";

const [, , fromFile, toFile, key] = process.argv;
if (!fromFile || !toFile || !key || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
  console.error("Usage: node scripts/sync-env-key.ts <from-file> <to-file> <KEY>");
  process.exit(2);
}

const source = existsSync(fromFile) ? readFileSync(fromFile, "utf8") : "";
const value = getEnvValue(source, key);
if (value === undefined || value === "") {
  console.error(`::error::${fromFile} has no ${key}.`);
  process.exit(1);
}

if (process.env.GITHUB_ACTIONS === "true") {
  console.log(`::add-mask::${value}`);
}

const target = existsSync(toFile) ? readFileSync(toFile, "utf8") : "";
const { text } = mergeEnv(target, { [key]: value }, { replace: [key] });
writeFileSync(toFile, text, { mode: 0o600 });
try {
  chmodSync(toFile, 0o600);
} catch {
  // Windows has no POSIX chmod modes.
}
