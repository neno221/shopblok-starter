import { deployEnv } from "../../config/deploy-env";

/**
 * The decisions of the staging seed's Medusa half (M7 D148, 5; `../seed-staging.ts`), as pure
 * functions, so that "a second run changes nothing and prints no secret" is tested without a
 * database.
 */

function isTestResendSender(raw: string | undefined): boolean {
  const text = (raw ?? "").trim();
  const angle = /<\s*([^<>\s]+)\s*>$/.exec(text);
  const address = (angle ? angle[1] : text)?.trim().toLowerCase() ?? "";
  return address.endsWith("@resend.dev");
}

/** Whether `SEED_DEMO` requests demo seeding (allowed on staging only; refused in production). */
export function shouldSeedDemo(env: Record<string, string | undefined>): boolean {
  try {
    return deployEnv(env) === "staging" && (env.SEED_DEMO ?? "").trim().toLowerCase() === "true";
  } catch {
    return false;
  }
}

/** Why the deployment seed must not run here, or `undefined` when it may. */
export function stagingSeedRefusal(env: Record<string, string | undefined>): string | undefined {
  let stage: ReturnType<typeof deployEnv>;
  try {
    stage = deployEnv(env);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  if (stage !== "staging" && stage !== "production")
    return "seed-staging runs on a deployment only (DEPLOY_ENV=staging or DEPLOY_ENV=production); in development, `pnpm bootstrap` seeds and makes the admin.";
  if (stage === "production") {
    const rawDemo = (env.SEED_DEMO ?? "").trim().toLowerCase();
    if (rawDemo !== "" && rawDemo !== "false")
      return "SEED_DEMO is forbidden in production (D133, GO-LIVE.md): unset SEED_DEMO before seeding production.";
  }
  if (adminEmail(env) === undefined)
    return "SEED_ADMIN_EMAIL is not an e-mail address, so there is nobody to invite to Medusa Admin.";
  // Without Resend, notification-local prints the invite's link, token and all, in the log.
  if ((env.RESEND_API_KEY ?? "").trim() === "" || (env.RESEND_FROM_EMAIL ?? "").trim() === "")
    return "seed-staging needs RESEND_API_KEY and RESEND_FROM_EMAIL: without them the invite's link, which carries its token, would be printed in the log instead of e-mailed.";
  if (stage === "production" && isTestResendSender(env.RESEND_FROM_EMAIL))
    return "RESEND_FROM_EMAIL uses Resend's test sender (@resend.dev), which is forbidden in production (GO-LIVE.md step 5).";
  return undefined;
}

/** Alias naming the parameterized staging/production deployment seed guard (M9 T141). */
export const deploySeedRefusal = stagingSeedRefusal;

/** `SEED_ADMIN_EMAIL`, trimmed and lowercased, when it looks like an address. */
export function adminEmail(env: Record<string, string | undefined>): string | undefined {
  const email = (env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
}

/**
 * The filter that finds `email` among Medusa's users and invites whatever its case: Medusa stores
 * an address as it was typed and Postgres compares text case-sensitively, so a user made by hand as
 * `Owner@Example.com` must still count (PR 149's review, item 7). `%`, `_` and a backslash are escaped, so
 * the pattern matches the address alone; `inviteAction` compares again exactly.
 */
export function emailFilter(email: string): { email: { $ilike: string } } {
  return { email: { $ilike: email.replace(/[\\%_]/g, (char) => `\\${char}`) } };
}

export type InviteRow = {
  id: string;
  email: string;
  accepted: boolean;
  expires_at: Date | string;
};

/**
 * What to do about Medusa Admin's invite for the seed's address:
 *
 * - `user-exists`: the address is a user already (the invite was accepted, or someone made it):
 *   nothing to send;
 * - `send`: an open invite exists and has not expired: its e-mail is sent again, which the e-mail's
 *   idempotency key (the token's hash) turns into nothing when it already went out;
 * - `refresh`: the open invite expired: a new token (`invite.resent`), then its e-mail;
 * - `create`: no invite yet.
 */
export type InviteAction =
  | { action: "user-exists" }
  | { action: "send"; inviteId: string }
  | { action: "refresh"; inviteId: string }
  | { action: "create" };

export function inviteAction(input: {
  email: string;
  userEmails: readonly string[];
  invites: readonly InviteRow[];
  now: Date;
}): InviteAction {
  const email = input.email.toLowerCase();
  if (input.userEmails.some((each) => each.toLowerCase() === email))
    return { action: "user-exists" };
  const open = input.invites
    .filter((invite) => invite.email.toLowerCase() === email && !invite.accepted)
    .sort((a, b) => new Date(b.expires_at).getTime() - new Date(a.expires_at).getTime());
  const [latest] = open;
  if (latest === undefined) return { action: "create" };
  return new Date(latest.expires_at).getTime() > input.now.getTime()
    ? { action: "send", inviteId: latest.id }
    : { action: "refresh", inviteId: latest.id };
}

/**
 * The run's one result line, `{"seedStaging":{…}}`, which `shopblok seed-staging` waits for
 * (`medusa exec` exits 0 even when the app could not load). It holds the steps' outcomes and the
 * store's publishable key, which is public (the storefront's bundle carries it) and the one value
 * T115 copies to Vercel. Never the invite's token, the admin's address or any other value.
 */
export function resultLine(result: {
  demo: "seeded" | "skipped";
  invite: InviteAction["action"];
  publishableKey: string;
}): string {
  return JSON.stringify({ seedStaging: result });
}
