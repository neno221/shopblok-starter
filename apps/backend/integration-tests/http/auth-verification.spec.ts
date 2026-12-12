/**
 * T44 (D64, SPEC §8.4): a customer's e-mail is verified before the account exists. Registering
 * and logging in give a restricted token (`verification_required`), which cannot create the
 * customer; the code goes out by the `email` channel as a link to the storefront's `/verify` page
 * in the shopper's market; confirming it lets the next login create the account. A password reset
 * goes out the same way to `/reset-password`. SETUP.md, "Verification on the backend (T44)",
 * lists a mutation that fails each test.
 *
 * Run (the compose stack up, from the repo root):
 *
 *   pnpm --filter @shopblok/backend test:integration:http auth-verification.spec
 */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { ContainerRegistrationKeys, generateJwtToken, Modules } from "@medusajs/framework/utils";
import { createApiKeysWorkflow } from "@medusajs/medusa/core-flows";

import { until } from "./search-locale.fixtures";

jest.setTimeout(120_000);

const STOREFRONT_URL = "http://localhost:8000";
process.env.STOREFRONT_URL = STOREFRONT_URL;

type Notification = {
  to: string;
  channel: string;
  template: string;
  data: Record<string, unknown>;
};

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("T44: e-mail verification and password reset", () => {
      let storeHeaders: Record<string, string>;

      const anyStatus = { validateStatus: () => true };
      const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

      /** The newest e-mail sent to `to` with `template`, once the subscriber has sent it. */
      const mailTo = async (to: string, template: string) => {
        const notifications = getContainer().resolve(Modules.NOTIFICATION);
        const { value } = await until(
          async () => {
            const sent = (await notifications.listNotifications(
              { to, template },
              { order: { created_at: "DESC" } },
            )) as unknown as Notification[];

            return sent[0];
          },
          { what: `${template} to ${to}` },
        );

        return value;
      };

      const register = async (email: string, password = "secret-password-1") => {
        const response = await api.post(
          "/auth/customer/emailpass/register",
          { email, password },
          anyStatus,
        );

        expect(response.status).toBe(200);

        return response.data.token as string;
      };

      const login = (email: string, password = "secret-password-1") =>
        api.post("/auth/customer/emailpass", { email, password }, anyStatus);

      const requestVerification = (token: string, email: string, metadata?: object) =>
        api.post(
          "/auth/verification/request",
          { entity_id: email, entity_type: "email", ...(metadata ? { metadata } : {}) },
          { headers: bearer(token), ...anyStatus },
        );

      const createCustomer = (token: string, email: string) =>
        api.post(
          "/store/customers",
          { email, first_name: "Ada", last_name: "Lovelace" },
          { headers: { ...storeHeaders, ...bearer(token) }, ...anyStatus },
        );

      beforeEach(async () => {
        const { result } = await createApiKeysWorkflow(getContainer()).run({
          input: { api_keys: [{ title: "Storefront", type: "publishable", created_by: "" }] },
        });

        storeHeaders = { "x-publishable-api-key": result[0]!.token };
      });

      it("creates the account only after the e-mail is verified, by a link in the shopper's market", async () => {
        const email = "ada@example.com";
        const registered = await register(email);

        // Unverified: the login says so, and its token cannot create the customer.
        const first = await login(email);

        expect(first.status).toBe(200);
        expect(first.data.verification_required).toBe(true);

        const restricted = first.data.token as string;
        const refused = await createCustomer(restricted, email);

        expect(refused.status).toBe(403);

        // Nor does the token /register gave.
        expect((await createCustomer(registered, email)).status).toBe(403);

        // The code goes out by e-mail, as a link to /verify under the market's prefix.
        const requested = await requestVerification(restricted, email, { market: "/us" });

        expect(requested.status).toBe(201);

        const mail = await mailTo(email, "customer-verification");
        const url = new URL(mail.data.url as string);

        expect(mail.channel).toBe("email");
        expect(`${url.origin}${url.pathname}`).toBe(`${STOREFRONT_URL}/us/verify`);
        expect(url.searchParams.get("code")).toBe(mail.data.code);

        // The /verify page confirms with the code alone, without the shopper's token.
        const confirmed = await api.post(
          "/auth/verification/confirm",
          { code: url.searchParams.get("code") },
          anyStatus,
        );

        expect(confirmed.status).toBe(200);
        expect(confirmed.data.entity_id).toBe(email);

        // W5: the same link opened again (a second render, a mail scanner) answers the same.
        const again = await api.post(
          "/auth/verification/confirm",
          { code: url.searchParams.get("code") },
          anyStatus,
        );

        expect(again.status).toBe(200);
        expect(again.data.entity_id).toBe(email);

        // A code that was never sent is still refused.
        const unknown = await api.post(
          "/auth/verification/confirm",
          { code: "no-such-code" },
          anyStatus,
        );

        expect(unknown.status).not.toBe(200);

        // PR 85 review, item 3: a used code answers no longer than the code itself lives (15 min).
        const auth = getContainer().resolve(Modules.AUTH);
        const [row] = await auth.listAuthVerifications({ entity_id: email });

        // The module's generated update, which its public interface leaves out.
        await (
          auth as unknown as {
            updateAuthVerifications(data: { id: string; requested_at: Date }): Promise<unknown>;
          }
        ).updateAuthVerifications({
          id: row?.id ?? "",
          requested_at: new Date(Date.now() - 16 * 60_000),
        });
        const expired = await api.post(
          "/auth/verification/confirm",
          { code: url.searchParams.get("code") },
          anyStatus,
        );

        expect(expired.status).not.toBe(200);

        // Verified: the next login's token creates the account.
        const second = await login(email);

        expect(second.status).toBe(200);
        expect(second.data.verification_required).not.toBe(true);

        // Verified, but only for its own address: not someone else's.
        expect((await createCustomer(second.data.token, "victim@example.com")).status).toBe(403);

        const created = await createCustomer(second.data.token, email);

        expect(created.status).toBe(200);

        const signedIn = await login(email);
        const me = await api.get("/store/customers/me", {
          headers: { ...storeHeaders, ...bearer(signedIn.data.token) },
          ...anyStatus,
        });

        expect(me.status).toBe(200);
        expect(me.data.customer.email).toBe(email);
      });

      it.each([
        ["names no market", "grace@example.com", undefined],
        [
          "names a market that is not a prefix",
          "hedy@example.com",
          { market: "//evil.example.com" },
        ],
      ])("links to the primary market when the request %s", async (_, email, metadata) => {
        // A fresh identity each: a repeated request keeps the first one's metadata.
        await register(email);

        const token = (await login(email)).data.token as string;

        expect((await requestVerification(token, email, metadata)).status).toBe(201);

        const url = new URL((await mailTo(email, "customer-verification")).data.url as string);

        expect(`${url.origin}${url.pathname}`).toBe(`${STOREFRONT_URL}/verify`);
      });

      it("sends no e-mail for an address the identity does not sign in with", async () => {
        const email = "eve@example.com";
        const victim = "bystander@example.com";

        await register(email);

        const token = (await login(email)).data.token as string;

        expect((await requestVerification(token, victim)).status).toBe(201);
        // A request for its own address after it: once that e-mail is there, the first event has
        // been handled too.
        expect((await requestVerification(token, email)).status).toBe(201);
        await mailTo(email, "customer-verification");

        const notifications = getContainer().resolve(Modules.NOTIFICATION);

        expect(await notifications.listNotifications({ to: victim })).toHaveLength(0);
      });

      it("sends a customer's password reset as a link to /reset-password in the shopper's market", async () => {
        const email = "alan@example.com";

        await register(email);

        const response = await api.post(
          "/auth/customer/emailpass/reset-password",
          { identifier: email, metadata: { market: "/ch/fr" } },
          anyStatus,
        );

        expect(response.status).toBe(201);

        const mail = await mailTo(email, "customer-password-reset");
        const url = new URL(mail.data.url as string);

        expect(mail.channel).toBe("email");
        expect(`${url.origin}${url.pathname}`).toBe(`${STOREFRONT_URL}/ch/fr/reset-password`);
        expect(url.searchParams.get("email")).toBe(email);
        expect(url.searchParams.get("token")).toBeTruthy();
      });

      it("creates a customer even when verification entity_id casing differs from signup email (LOG-03, GAP-05)", async () => {
        const registeredEmail = "Ada.Mixed@Example.com";
        const lowerEmail = "ada.mixed@example.com";

        await register(registeredEmail);
        const restricted = (await login(registeredEmail)).data.token as string;
        expect((await requestVerification(restricted, lowerEmail)).status).toBe(201);

        const mail = await mailTo(lowerEmail, "customer-verification");
        expect(
          (
            await api.post(
              "/auth/verification/confirm",
              { code: mail.data.code as string },
              anyStatus,
            )
          ).status,
        ).toBe(200);

        // Medusa's core login compares entity_id case-sensitively in Postgres; isolate verified.ts's
        // case-insensitive verification.entity_id vs provider.entity_id gate directly.
        const auth = getContainer().resolve(Modules.AUTH);
        const [identity] = await auth.listAuthIdentities({
          provider_identities: { entity_id: registeredEmail, provider: "emailpass" },
        });
        expect(identity).toBeDefined();
        const { http } = getContainer().resolve(
          ContainerRegistrationKeys.CONFIG_MODULE,
        ).projectConfig;
        const unrestrictedToken = generateJwtToken(
          {
            actor_id: "",
            actor_type: "customer",
            auth_identity_id: identity!.id,
            app_metadata: {},
          },
          { secret: http.jwtSecret, expiresIn: "1h" },
        );

        // Still rejects an unrelated email even after mixed-case verification.
        expect((await createCustomer(unrestrictedToken, "someone-else@example.com")).status).toBe(
          403,
        );
        // Accepts body email regardless of casing as long as it matches the verified address.
        const created = await createCustomer(unrestrictedToken, "ADA.MIXED@EXAMPLE.COM");
        expect(created.status).toBe(200);

        // Reverse direction: registered lowercase, verified with mixed case.
        const lowerRegistered = "grace.lower@example.com";
        const mixedVerify = "Grace.Lower@Example.com";
        await register(lowerRegistered);
        const lowerRestricted = (await login(lowerRegistered)).data.token as string;
        expect((await requestVerification(lowerRestricted, mixedVerify)).status).toBe(201);
        const reverseMail = await mailTo(mixedVerify, "customer-verification");
        expect(
          (
            await api.post(
              "/auth/verification/confirm",
              { code: reverseMail.data.code as string },
              anyStatus,
            )
          ).status,
        ).toBe(200);
        const [lowerIdentity] = await auth.listAuthIdentities({
          provider_identities: { entity_id: lowerRegistered, provider: "emailpass" },
        });
        expect(lowerIdentity).toBeDefined();
        const reverseToken = generateJwtToken(
          {
            actor_id: "",
            actor_type: "customer",
            auth_identity_id: lowerIdentity!.id,
            app_metadata: {},
          },
          { secret: http.jwtSecret, expiresIn: "1h" },
        );
        expect((await createCustomer(reverseToken, lowerRegistered)).status).toBe(200);
      });

      it("isolates cross-identity verification/request from an existing registered victim (SEC-04, GAP-05)", async () => {
        const attacker = "cross.attacker@example.com";
        const victim = "cross.victim@example.com";

        await register(attacker);
        await register(victim);

        const attackerToken = (await login(attacker)).data.token as string;
        const victimToken = (await login(victim)).data.token as string;

        // Attacker requests verification naming victim's registered email, then requests their own
        // to flush the event bus.
        expect((await requestVerification(attackerToken, victim)).status).toBe(201);
        expect((await requestVerification(attackerToken, attacker)).status).toBe(201);
        await mailTo(attacker, "customer-verification");

        const notifications = getContainer().resolve(Modules.NOTIFICATION);
        expect(await notifications.listNotifications({ to: victim })).toHaveLength(0);

        // Victim's own verification flow remains completely intact and succeeds.
        expect((await requestVerification(victimToken, victim, { market: "/us" })).status).toBe(
          201,
        );
        const victimMail = await mailTo(victim, "customer-verification");
        expect(
          (
            await api.post(
              "/auth/verification/confirm",
              { code: victimMail.data.code as string },
              anyStatus,
            )
          ).status,
        ).toBe(200);

        const verifiedLogin = await login(victim);
        expect(verifiedLogin.status).toBe(200);
        expect(verifiedLogin.data.verification_required).not.toBe(true);
        expect((await createCustomer(verifiedLogin.data.token as string, victim)).status).toBe(200);
      });
    });
  },
});
