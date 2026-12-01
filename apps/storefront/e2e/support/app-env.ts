import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { isRemote, refuseInRemoteMode } from "./remote";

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

/**
 * `appEnv`, trimmed, or blank when the app has no such value. In the remote mode, blank for what the
 * environment does not carry (an optional key: a sink, a signature); a setting a check judges the
 * target by is `targetSetting`'s.
 */
export function appEnvOrBlank(app: "backend" | "storefront", name: string): string {
  try {
    return appEnv(app, name).trim();
  } catch {
    return "";
  }
}

/**
 * A setting the target runs with, which a check judges it by (`CSP_MODE`, `DEPLOY_ENV`,
 * `NEXT_PUBLIC_BASE_URL`), trimmed. In the remote mode (M7 T118) the caller passes it, blank for
 * unset (`.github/actions/remote-checks`); one it leaves out throws, rather than reading as the
 * local stack's default, so a report-only or production target is not judged as an enforcing
 * preview. Otherwise `appEnvOrBlank`.
 */
export function targetSetting(name: "CSP_MODE" | "DEPLOY_ENV" | "NEXT_PUBLIC_BASE_URL"): string {
  if (!isRemote()) return appEnvOrBlank("storefront", name);
  const value = process.env[name];
  if (value === undefined) {
    throw new Error(
      `remote mode: ${name} is not in the environment. Pass it as the target runs with it (blank for unset), as .github/actions/remote-checks/action.yml says.`,
    );
  }
  return value.trim();
}
