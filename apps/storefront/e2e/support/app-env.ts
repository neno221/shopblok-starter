import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { refuseInRemoteMode } from "./remote";

/**
 * A value from an app's `.env` (what bootstrap wrote), the environment first. In the remote mode
 * (M7 T118) the environment only: the `.env` files are the local stack's.
 */
export function appEnv(app: "backend" | "storefront", name: string): string {
  const fromShell = process.env[name];
  if (fromShell) return fromShell;
  refuseInRemoteMode(`${name} from apps/${app}/.env`);
  const file = path.resolve(import.meta.dirname, `../../../${app}/.env`);
  const value = parseEnv(readFileSync(file, "utf8"))[name];
  if (!value) throw new Error(`${name} is not set in ${file}. Run pnpm bootstrap.`);
  return value;
}

/** `appEnv`, trimmed, or blank when the app has no such value. */
export function appEnvOrBlank(app: "backend" | "storefront", name: string): string {
  try {
    return appEnv(app, name).trim();
  } catch {
    return "";
  }
}
