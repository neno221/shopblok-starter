// M9 T140 (LOG-20, SEC-10, Opt-1): copies one key from a source `.env` file into a target `.env`
// file using `mergeEnv` instead of `sed`, so values containing `|`, `&`, `\`, `$`, or quotes are
// never corrupted or interpreted by a shell. Rejects symlinks/non-regular files via `lstatSync` +
// `O_NOFOLLOW`, rejects CR/LF before emitting `::add-mask::`, and prints no secret values.
//
//   node scripts/sync-env-key.ts <from-file> <to-file> <KEY>
import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  writeSync,
} from "node:fs";
import { getEnvValue, mergeEnv } from "./lib/env-file.ts";

const O_NOFOLLOW = constants.O_NOFOLLOW ?? 0;

function readRegularFileNoFollow(filePath: string): string | undefined {
  let st;
  try {
    st = lstatSync(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new Error(`Refusing symlink or non-regular file: ${filePath}`);
  }
  const fd = openSync(filePath, constants.O_RDONLY | O_NOFOLLOW);
  try {
    const fdStat = fstatSync(fd);
    if (!fdStat.isFile()) {
      throw new Error(`Refusing non-regular file: ${filePath}`);
    }
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}

function writeRegularFileNoFollow(filePath: string, content: string): void {
  try {
    const st = lstatSync(filePath);
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new Error(`Refusing symlink or non-regular target: ${filePath}`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const fd = openSync(
    filePath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | O_NOFOLLOW,
    0o600,
  );
  try {
    const fdStat = fstatSync(fd);
    if (!fdStat.isFile()) {
      throw new Error(`Refusing non-regular target: ${filePath}`);
    }
    writeSync(fd, content, 0, "utf8");
  } finally {
    closeSync(fd);
  }
  try {
    chmodSync(filePath, 0o600);
  } catch {
    // Windows has no POSIX chmod modes.
  }
}

const [, , fromFile, toFile, key] = process.argv;
if (!fromFile || !toFile || !key || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
  console.error("Usage: node scripts/sync-env-key.ts <from-file> <to-file> <KEY>");
  process.exit(2);
}

let source: string | undefined;
try {
  source = readRegularFileNoFollow(fromFile);
} catch (error) {
  console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
if (source === undefined) {
  console.error(`::error::Source file ${fromFile} does not exist.`);
  process.exit(1);
}

const value = getEnvValue(source, key);
if (value === undefined || value === "") {
  console.error(`::error::${fromFile} has no ${key}.`);
  process.exit(1);
}
if (/[\r\n]/.test(value)) {
  console.error(`::error::${fromFile} ${key} contains a line break and cannot be synced safely.`);
  process.exit(1);
}

if (process.env.GITHUB_ACTIONS === "true") {
  console.log(`::add-mask::${value}`);
}

try {
  const target = readRegularFileNoFollow(toFile) ?? "";
  const { text } = mergeEnv(target, { [key]: value }, { replace: [key] });
  writeRegularFileNoFollow(toFile, text);
} catch (error) {
  console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
