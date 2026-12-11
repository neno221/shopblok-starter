import { MedusaModule } from "@medusajs/framework/modules-sdk";
import type { ExecArgs } from "@medusajs/framework/types";
import { MedusaError, Modules, RBAC_SUPER_ADMIN_ROLE_ID } from "@medusajs/framework/utils";
import { deployEnv } from "../config/deploy-env";
import { emailFilter } from "./lib/staging-seed";

/**
 * Creates the local development Medusa Admin account reading `BOOTSTRAP_ADMIN_EMAIL` and
 * `BOOTSTRAP_ADMIN_PASSWORD` from the environment instead of CLI `argv` (M9 T140 / SEC-22), so the
 * password never appears in process listings (`ps`). Refuses any deployed environment (`staging` or
 * `production`). Prints one JSON marker line: `{"ensureDevAdmin":{"status":"created"|"exists"}}`.
 */
export default async function ensureDevAdmin({ container }: ExecArgs): Promise<void> {
  if (deployEnv(process.env) !== undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "ensure-dev-admin is for local development only and refuses DEPLOY_ENV/VERCEL_ENV deployments.",
    );
  }
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL ?? "").trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
  if (email === "" || password === "") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set.",
    );
  }

  const userService = container.resolve(Modules.USER);
  const byEmail = emailFilter(email) as unknown as { email: string };
  const existing = await userService.listUsers(byEmail, { select: ["email"] });
  if (existing.some((user) => user.email.toLowerCase() === email.toLowerCase())) {
    console.log(JSON.stringify({ ensureDevAdmin: { status: "exists" } }));
    return;
  }

  const authService = container.resolve(Modules.AUTH);
  const workflowService = container.resolve(Modules.WORKFLOW_ENGINE);

  let userRoles: { role_id: string }[] = [];
  if (MedusaModule.isInstalled(Modules.RBAC)) {
    const rbacService = container.resolve(Modules.RBAC);
    const superAdminRoles = await rbacService.listRbacRoles({ id: RBAC_SUPER_ADMIN_ROLE_ID });
    if (superAdminRoles.length > 0 && superAdminRoles[0]?.id) {
      userRoles = [{ role_id: superAdminRoles[0].id }];
    }
  }

  const { result: users } = (await workflowService.run("create-users-workflow", {
    input: {
      users: [{ email, roles: userRoles }],
    },
  })) as { result: { id: string }[] };
  const createdUser = users[0];
  if (!createdUser?.id) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "create-users-workflow did not return a user.",
    );
  }

  try {
    const { authIdentity, error } = await authService.register("emailpass", {
      body: { email, password },
    });
    if (error || !authIdentity?.id) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        error ?? "authService.register did not return an auth identity.",
      );
    }

    await authService.updateAuthIdentities({
      id: authIdentity.id,
      app_metadata: { user_id: createdUser.id },
    });
  } catch (err) {
    // M9 T140 (Opt-6): avoid leaving an orphaned credential-less admin user if auth linking fails.
    try {
      await userService.deleteUsers([createdUser.id]);
    } catch {
      // Best-effort rollback; preserve the original registration error.
    }
    throw err;
  }

  console.log(JSON.stringify({ ensureDevAdmin: { status: "created" } }));
}
