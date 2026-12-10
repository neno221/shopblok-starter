// Masks the keys in log files before CI uploads them (M6 D114, T93; expanded M9 T133, SEC-20):
// GitHub masks a secret in a step's output but not in the files a job uploads. Run with plain
// `node scripts/mask-keys.ts [--secrets-file <path>]... <file or folder>...`; each text file is
// rewritten in place with every key-shaped string (`lib/no-keys.ts`), the value of every variable
// named in `MASK_KEYS_FROM`, and secret-named values from any `--secrets-file` (or `-- --env-file`)
// replaced by `***`. A folder is read with everything below it. Prints how many it masked, never what.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { isBinary, maskKeys } from "./lib/no-keys.ts";

const ENV_SECRET_NAME =
  /(?:SECRET|PASSWORD|TOKEN|API_KEY|DATABASE_URL|DATABASE_URI|REDIS_URL|ACCESS_KEY|PRIVATE_KEY|MASTER_KEY|DSN)/i;

const envFiles: string[] = [];
const targets: string[] = [];
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index]!;
  if (arg === "--secrets-file" || arg === "--env-file") {
    const next = args[index + 1];
    if (next === undefined || next === "" || next.startsWith("--")) {
      console.error(`mask-keys: ${arg} requires a file path argument.`);
      process.exit(1);
    }
    envFiles.push(next);
    index += 1;
  } else {
    targets.push(arg);
  }
}

const names = (process.env["MASK_KEYS_FROM"] ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter((name) => name !== "");
const valueSet = new Set<string>(
  names.flatMap((name) => {
    const value = process.env[name];
    return value === undefined || value.trim() === "" ? [] : [value.trim()];
  }),
);

for (const envFile of envFiles) {
  if (!existsSync(envFile)) continue;
  const parsed = parseEnv(readFileSync(envFile, "utf8"));
  for (const [key, raw] of Object.entries(parsed)) {
    if (raw === undefined || key.startsWith("NEXT_PUBLIC_") || !ENV_SECRET_NAME.test(key)) {
      continue;
    }
    const trimmed = raw.trim();
    if (trimmed.length >= 8) valueSet.add(trimmed);
  }
}

const values = [...valueSet];

function files(target: string): string[] {
  let stat;
  try {
    stat = statSync(target);
  } catch {
    return [];
  }
  if (stat.isFile()) return [target];
  if (!stat.isDirectory()) return [];
  return readdirSync(target, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() || entry.isFile() ? files(path.join(target, entry.name)) : [],
  );
}

let changed = 0;
let read = 0;
for (const file of targets.flatMap(files)) {
  const bytes = readFileSync(file);
  if (isBinary(bytes)) continue;
  read += 1;
  const text = bytes.toString("utf8");
  const masked = maskKeys(text, values);
  if (masked !== text) {
    writeFileSync(file, masked);
    changed += 1;
  }
}
console.log(
  `mask-keys: ${read} files read, ${changed} masked (by pattern, and by ${values.length} secret values from ${names.length} named variables + ${envFiles.length} env files).`,
);
