/**
 * M7 D142 (T108): Medusa's limiter. Sign-ins are counted per signed address and e-mail; a call the
 * storefront did not sign, or signed for another path, method or address, is counted on the
 * caller's own address; a `server` call skips the per-address counters but not a cart's; the
 * storefront's own rules are consumed through `POST /shopblok/rate-limit`, which takes signed calls
 * only; and with Redis stopped every request passes, with one warning. SETUP.md, "Rate limits and
 * Turnstile (T108)", lists the mutations each test catches.
 *
 * Run (the compose stack up, from the repo root):
 *
 *   pnpm --filter @shopblok/backend test:integration:http rate-limit.spec
 */
import { createHash } from "node:crypto";

import { ContainerRegistrationKeys, generateJwtToken } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows";

import { Limiter, setProcessLimiter } from "../../src/lib/rate-limit/limiter";
import { clientHeader } from "../../src/lib/rate-limit/signature";
import { MemoryStore, RedisStore } from "../../src/lib/rate-limit/store";

jest.setTimeout(180_000);

const SECRET = "integration-test-signing-secret-0123456789";
process.env.STOREFRONT_SIGNING_SECRET = SECRET;
process.env.AUTH_MFA_ENCRYPTION_KEY ??= "integration-test-mfa-key-0123456789abcdef";

const anyStatus = { validateStatus: () => true };
const now = () => Math.floor(Date.now() / 1000);

/** The header the storefront's server sends for `address` on this call. */
const signed = (address: string, method: string, path: string) => ({
  "x-shopblok-client": clientHeader(SECRET, { address, time: now(), method, path }),
});

const LOGIN = "/auth/customer/emailpass";
const ADMIN_LOGIN = "/auth/user/emailpass";

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("D142: the rate limits", () => {
      let storeHeaders: Record<string, string>;
      let serial = 0;
      /** A fresh visitor address and e-mail per test: the counters live as long as the app. */
      const visitor = () => {
        serial += 1;
        return { address: `203.0.113.${serial}`, email: `visitor${serial}@example.com` };
      };

      const post = (path: string, body: object, headers: Record<string, string> = {}) =>
        api.post(path, body, { headers, ...anyStatus });

      const statuses = async (n: number, call: () => Promise<{ status: number }>) => {
        const out: number[] = [];
        for (let i = 0; i < n; i += 1) out.push((await call()).status);
        return out;
      };

      beforeEach(async () => {
        // A fresh in-memory limiter per test, so one test's counters never decide another's.
        setProcessLimiter(new Limiter(new MemoryStore()));
        const container = getContainer();
        const { result } = await createApiKeysWorkflow(container).run({
          input: { api_keys: [{ title: "Storefront", type: "publishable", created_by: "" }] },
        });
        const { result: channels } = await createSalesChannelsWorkflow(container).run({
          input: { salesChannelsData: [{ name: `Rate Limit Channel ${serial}` }] },
        });
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: { id: result[0]!.id, add: [channels[0]!.id] },
        });
        storeHeaders = { "x-publishable-api-key": result[0]!.token };
      });

      afterAll(() => setProcessLimiter(undefined));

      it("refuses the 11th customer login in 15 minutes for one signed address and e-mail", async () => {
        const { address, email } = visitor();
        const login = (from: string) =>
          post(LOGIN, { email, password: "wrong-password" }, signed(from, "POST", LOGIN));

        expect(await statuses(10, () => login(address))).toEqual(Array(10).fill(401));
        const refused = await login(address);

        expect(refused.status).toBe(429);
        // Medusa 2.23.2 (#18036) runs constant-time hashing on unknown emails too, so 10 refusals
        // can cross a second boundary inside the 15-minute (900 s) window.
        const retryAfter = Number(refused.headers["retry-after"]);
        expect(Number.isInteger(retryAfter)).toBe(true);
        expect(retryAfter).toBeGreaterThanOrEqual(885);
        expect(retryAfter).toBeLessThanOrEqual(900);
        expect(refused.headers["retry-after"]).toBe(String(retryAfter));
        expect(refused.data).toEqual({
          type: "too_many_requests",
          message: `Too many requests: retry after ${retryAfter} s.`,
          retry_after: retryAfter,
        });
        // Another visitor, signed, with the same e-mail passes.
        expect((await login(visitor().address)).status).toBe(401);
      });

      it("refuses Medusa Admin's 11th sign-in the same way", async () => {
        const { address, email } = visitor();
        const login = (from: string) =>
          post(ADMIN_LOGIN, { email, password: "wrong" }, signed(from, "POST", ADMIN_LOGIN));

        expect(await statuses(10, () => login(address))).toEqual(Array(10).fill(401));
        expect((await login(address)).status).toBe(429);
        expect((await login(visitor().address)).status).toBe(401);
      });

      it.each([
        ["the customer's sign-in", LOGIN, "/auth/customer/%65mailpass", 401],
        ["Medusa Admin's sign-in", ADMIN_LOGIN, "/auth/user/%65mailpass", 401],
        [
          "the customer's sign-in, with two letters encoded",
          LOGIN,
          "/auth/%63ustomer/emailp%61ss",
          401,
        ],
      ])(
        "counts %s on a percent-encoded path on the same counter",
        async (_name, plain, encoded, status) => {
          const { address, email } = visitor();
          const login = (path: string) =>
            post(path, { email, password: "wrong" }, signed(address, "POST", path));

          expect(await statuses(5, () => login(plain))).toEqual(Array(5).fill(status));
          expect(await statuses(5, () => login(encoded))).toEqual(Array(5).fill(status));
          expect((await login(encoded)).status).toBe(429);
          expect((await login(plain)).status).toBe(429);
        },
      );

      it("counts a percent-encoded register and reset on the same counters", async () => {
        const { address } = visitor();
        const register = (path: string, n: number) =>
          post(
            path,
            { email: `register${n}@example.com`, password: "secret-password-1" },
            signed(address, "POST", path),
          );
        const paths = ["/auth/customer/emailpass/register", "/auth/customer/%65mailpass/register"];
        const results: number[] = [];
        for (let n = 0; n < 5; n += 1) results.push((await register(paths[n % 2]!, n)).status);
        expect(results).not.toContain(429);
        expect((await register(paths[1]!, 5)).status).toBe(429);

        const reset = (path: string) =>
          post(path, { identifier: "nobody@example.com" }, signed(address, "POST", path));
        const resets = [
          "/auth/user/emailpass/reset-password",
          "/auth/user/%65mailpass/reset-password",
        ];
        const resetResults: number[] = [];
        for (let n = 0; n < 3; n += 1) resetResults.push((await reset(resets[n % 2]!)).status);
        expect(resetResults).not.toContain(429);
        expect((await reset(resets[1]!)).status).toBe(429);
      });

      it("counts GET and HEAD sign-ins on POST's counter, which Medusa serves too", async () => {
        const { address, email } = visitor();
        const login = (method: "GET" | "HEAD" | "POST") =>
          api.request({
            method,
            url: LOGIN,
            data: { email, password: "wrong-password" },
            headers: signed(address, method, LOGIN),
            ...anyStatus,
          });

        expect(await statuses(5, () => login("GET"))).toEqual(Array(5).fill(401));
        expect(await statuses(5, () => login("HEAD"))).toEqual(Array(5).fill(401));
        for (const method of ["GET", "HEAD", "POST"] as const)
          expect((await login(method)).status).toBe(429);
      });

      it.each([
        ["sign-in", "/auth/other/emailpass", "POST"],
        ["sign-in by GET", "/auth/other/emailpass", "GET"],
        ["register", "/auth/other/emailpass/register", "POST"],
        ["reset", "/auth/other/emailpass/reset-password", "POST"],
      ])(
        "refuses an e-mail-and-password %s for an actor that does not exist",
        async (_name, path, method) => {
          const { email } = visitor();
          await post("/auth/customer/emailpass/register", { email, password: "secret-password-1" });
          const answer = await api.request({
            method,
            url: path,
            // Medusa's own validation of the reset's body runs first, and takes no other keys.
            data: path.endsWith("/reset-password")
              ? { identifier: email }
              : { email, password: "secret-password-1" },
            ...anyStatus,
          });
          expect(answer.status).toBe(400);
          expect(answer.data).toMatchObject({ type: "not_allowed" });
        },
      );

      it("refuses the 6th admin register in an hour for one address", async () => {
        const { address } = visitor();
        const PATH = "/auth/user/emailpass/register";
        const register = (n: number) =>
          post(
            PATH,
            { email: `invitee${n}@example.com`, password: "secret-password-1" },
            signed(address, "POST", PATH),
          );
        for (let n = 0; n < 5; n += 1) expect((await register(n)).status).toBe(200);
        expect((await register(5)).status).toBe(429);
      });

      it("keys verification requests on auth identity instead of body.entity_id (SEC-04)", async () => {
        const PATH = "/auth/verification/request";
        const a = visitor();
        const b = visitor();
        const regA = await post(
          "/auth/customer/emailpass/register",
          { email: a.email, password: "secret-password-1" },
          signed(a.address, "POST", "/auth/customer/emailpass/register"),
        );
        const regB = await post(
          "/auth/customer/emailpass/register",
          { email: b.email, password: "secret-password-1" },
          signed(b.address, "POST", "/auth/customer/emailpass/register"),
        );
        expect(regA.status).toBe(200);
        expect(regB.status).toBe(200);

        const authA = `Bearer ${regA.data.token as string}`;
        const authB = `Bearer ${regB.data.token as string}`;
        // Account A targeting B's email hits A's own identity limit (5/hr) and cannot lock out B.
        for (let n = 0; n < 5; n += 1) {
          const res = await post(
            PATH,
            { entity_id: b.email, entity_type: "email" },
            { authorization: authA, ...signed(a.address, "POST", PATH) },
          );
          expect(res.status).toBe(201);
        }
        expect(
          (
            await post(
              PATH,
              { entity_id: b.email, entity_type: "email" },
              { authorization: authA, ...signed(a.address, "POST", PATH) },
            )
          ).status,
        ).toBe(429);

        expect(
          (
            await post(
              PATH,
              { entity_id: b.email, entity_type: "email" },
              { authorization: authB, ...signed(b.address, "POST", PATH) },
            )
          ).status,
        ).toBe(201);
      });

      it("limits verification requests per address across distinct auth identities", async () => {
        const PATH = "/auth/verification/request";
        const sharedAddress = visitor().address;
        const tokens: { token: string; email: string }[] = [];
        for (let i = 0; i < 6; i += 1) {
          const who = visitor();
          const reg = await post(
            "/auth/customer/emailpass/register",
            { email: who.email, password: "secret-password-1" },
            signed(who.address, "POST", "/auth/customer/emailpass/register"),
          );
          expect(reg.status).toBe(200);
          tokens.push({ token: reg.data.token as string, email: who.email });
        }

        const results: number[] = [];
        for (let i = 0; i < 5; i += 1) {
          for (let j = 0; j < 4; j += 1) {
            results.push(
              (
                await post(
                  PATH,
                  { entity_id: tokens[i]!.email, entity_type: "email" },
                  {
                    authorization: `Bearer ${tokens[i]!.token}`,
                    ...signed(sharedAddress, "POST", PATH),
                  },
                )
              ).status,
            );
          }
        }
        expect(results).not.toContain(429);
        expect(
          (
            await post(
              PATH,
              { entity_id: tokens[5]!.email, entity_type: "email" },
              {
                authorization: `Bearer ${tokens[5]!.token}`,
                ...signed(sharedAddress, "POST", PATH),
              },
            )
          ).status,
        ).toBe(429);
      });

      it("limits verification confirmation per code across addresses (SEC-06)", async () => {
        const PATH = "/auth/verification/confirm";
        const results: number[] = [];
        for (let n = 0; n < 5; n += 1) {
          results.push(
            (await post(PATH, { code: "probe-code-001" }, signed(visitor().address, "POST", PATH)))
              .status,
          );
        }
        expect(results).not.toContain(429);
        expect(
          (await post(PATH, { code: "probe-code-001" }, signed(visitor().address, "POST", PATH)))
            .status,
        ).toBe(429);
      });

      it("limits password updates per identity and per address ahead of token consumption (SEC-13)", async () => {
        const PATH = "/auth/customer/emailpass/update";
        const ENCODED = "/auth/customer/%65mailpass/update";
        const headers = [
          "Bearer shared-reset-token-1",
          "bearer shared-reset-token-1",
          "Bearer  shared-reset-token-1",
          "bearer   shared-reset-token-1",
          "Bearer shared-reset-token-1",
        ];
        for (const authorization of headers) {
          const res = await post(
            PATH,
            { password: "new-password-1" },
            { authorization, ...signed(visitor().address, "POST", PATH) },
          );
          expect(res.status).not.toBe(429);
        }
        expect(
          (
            await post(
              ENCODED,
              { password: "new-password-1" },
              {
                authorization: "bearer   shared-reset-token-1",
                ...signed(visitor().address, "POST", ENCODED),
              },
            )
          ).status,
        ).toBe(429);

        // Blank Authorization headers skip the identity key instead of collapsing into sha256("").
        for (const blank of ["", "   "]) {
          for (let n = 0; n < 4; n += 1) {
            const res = await post(
              PATH,
              { password: "new-password-1" },
              { authorization: blank, ...signed(visitor().address, "POST", PATH) },
            );
            expect(res.status).not.toBe(429);
          }
        }

        const sharedAddress = visitor().address;
        for (let n = 0; n < 10; n += 1) {
          const res = await post(
            PATH,
            { password: "new-password-1" },
            { authorization: `Bearer token-${n}`, ...signed(sharedAddress, "POST", PATH) },
          );
          expect(res.status).not.toBe(429);
        }
        expect(
          (
            await post(
              PATH,
              { password: "new-password-1" },
              { authorization: "Bearer token-10", ...signed(sharedAddress, "POST", PATH) },
            )
          ).status,
        ).toBe(429);
      });

      it("limits MFA factor/challenge/recovery-codes creation, review deletion, and wishlist merge IP caps (SEC-06, SEC-13)", async () => {
        const { http } = getContainer().resolve(
          ContainerRegistrationKeys.CONFIG_MODULE,
        ).projectConfig;
        const makeAdminJwt = (id: string) =>
          generateJwtToken(
            {
              actor_id: id,
              actor_type: "user",
              auth_identity_id: `auth_${id}`,
              app_metadata: { user_id: id },
            },
            { secret: http.jwtSecret, expiresIn: "1h" },
          );
        const adminJwt = makeAdminJwt("usr_rate_mfa");

        const factorStatuses = await statuses(10, () =>
          post(
            "/auth/mfa/factors",
            { provider: "invalid" },
            {
              authorization: `Bearer ${adminJwt}`,
              ...signed(visitor().address, "POST", "/auth/mfa/factors"),
            },
          ),
        );
        expect(factorStatuses).not.toContain(429);
        expect(
          (
            await post(
              "/auth/mfa/factors",
              { provider: "invalid" },
              {
                authorization: `Bearer ${adminJwt}`,
                ...signed(visitor().address, "POST", "/auth/mfa/factors"),
              },
            )
          ).status,
        ).toBe(429);

        const recoveryJwt = makeAdminJwt("usr_rate_recovery");
        const recoveryStatuses = await statuses(10, () =>
          post(
            "/auth/mfa/recovery-codes",
            {},
            {
              authorization: `Bearer ${recoveryJwt}`,
              ...signed(visitor().address, "POST", "/auth/mfa/recovery-codes"),
            },
          ),
        );
        expect(recoveryStatuses).not.toContain(429);
        expect(
          (
            await post(
              "/auth/mfa/recovery-codes",
              {},
              {
                authorization: `Bearer ${recoveryJwt}`,
                ...signed(visitor().address, "POST", "/auth/mfa/recovery-codes"),
              },
            )
          ).status,
        ).toBe(429);

        const challengeStatuses = await statuses(10, () =>
          post(
            "/auth/mfa/challenges",
            {},
            {
              authorization: `Bearer ${adminJwt}`,
              ...signed(visitor().address, "POST", "/auth/mfa/challenges"),
            },
          ),
        );
        expect(challengeStatuses).not.toContain(429);
        expect(
          (
            await post(
              "/auth/mfa/challenges",
              {},
              {
                authorization: `Bearer ${adminJwt}`,
                ...signed(visitor().address, "POST", "/auth/mfa/challenges"),
              },
            )
          ).status,
        ).toBe(429);

        const customerJwt = (id: string) =>
          generateJwtToken(
            {
              actor_id: id,
              actor_type: "customer",
              auth_identity_id: `auth_${id}`,
              app_metadata: { customer_id: id },
            },
            { secret: http.jwtSecret, expiresIn: "1h" },
          );

        const revPath = "/store/customers/me/reviews/rev_nonexistent";
        const cusRevToken = customerJwt("cus_rate_rev");
        const deleteStatuses = await statuses(
          20,
          async () =>
            await api.delete(revPath, {
              headers: {
                ...storeHeaders,
                authorization: `Bearer ${cusRevToken}`,
                ...signed(visitor().address, "DELETE", revPath),
              },
              ...anyStatus,
            }),
        );
        expect(deleteStatuses).not.toContain(429);
        expect(
          (
            await api.delete(revPath, {
              headers: {
                ...storeHeaders,
                authorization: `Bearer ${cusRevToken}`,
                ...signed(visitor().address, "DELETE", revPath),
              },
              ...anyStatus,
            })
          ).status,
        ).toBe(429);

        // wishlist-merge:address caps at 20/hr across multiple customers from one IP.
        const mergePath = "/store/customers/me/wishlist/merge";
        const mergeIp = visitor().address;
        for (const cid of ["cus_merge_1", "cus_merge_2"]) {
          const tok = customerJwt(cid);
          for (let n = 0; n < 10; n += 1) {
            const res = await post(
              mergePath,
              { items: [] },
              {
                ...storeHeaders,
                authorization: `Bearer ${tok}`,
                ...signed(mergeIp, "POST", mergePath),
              },
            );
            expect(res.status).toBe(200);
          }
        }
        expect(
          (
            await post(
              mergePath,
              { items: [] },
              {
                ...storeHeaders,
                authorization: `Bearer ${customerJwt("cus_merge_3")}`,
                ...signed(mergeIp, "POST", mergePath),
              },
            )
          ).status,
        ).toBe(429);
      });

      it("keys an unsigned call on the caller's own address", async () => {
        const { email } = visitor();
        const unsigned = () => post(LOGIN, { email, password: "wrong" });

        expect(await statuses(10, unsigned)).toEqual(Array(10).fill(401));
        expect((await unsigned()).status).toBe(429);
        // The caller's address is Express's `req.ip`: Medusa trusts one proxy hop (`trust proxy` 1,
        // Railway's), so a call through a proxy is counted for the address that proxy saw.
        expect(
          (await post(LOGIN, { email, password: "x" }, { "x-forwarded-for": "198.51.100.9" }))
            .status,
        ).toBe(401);
        // A signed visitor is not in the caller's counter.
        expect(
          (
            await post(
              LOGIN,
              { email, password: "wrong" },
              signed(visitor().address, "POST", LOGIN),
            )
          ).status,
        ).toBe(401);
      });

      it("keys a forged signature on the caller, never on the address it names", async () => {
        const { address: named, email } = visitor();
        const good = signed(named, "POST", LOGIN)["x-shopblok-client"];
        const forged = { "x-shopblok-client": good.replace(/[0-9a-f]{8}$/, "00000000") };

        expect(await statuses(11, () => post(LOGIN, { email, password: "wrong" }, forged))).toEqual(
          [...Array(10).fill(401), 429],
        );
        // The named address's own counter is untouched.
        expect(
          (await post(LOGIN, { email, password: "wrong" }, signed(named, "POST", LOGIN))).status,
        ).toBe(401);
      });

      it("keys a header replayed on another path or method on the caller", async () => {
        const { address: named, email } = visitor();
        const forAdmin = signed(named, "POST", ADMIN_LOGIN);
        const forGet = signed(named, "GET", LOGIN);

        const replays = await statuses(
          11,
          (() => {
            let i = 0;
            return () =>
              post(LOGIN, { email, password: "wrong" }, i++ % 2 === 0 ? forAdmin : forGet);
          })(),
        );

        expect(replays).toEqual([...Array(10).fill(401), 429]);
        expect(
          (await post(LOGIN, { email, password: "wrong" }, signed(named, "POST", LOGIN))).status,
        ).toBe(401);
      });

      it("lets a `server` call past /store/*'s limit, but not past a cart's", async () => {
        const path = "/store/regions";
        const asServer = () =>
          api.get(`${path}?limit=1`, {
            headers: { ...storeHeaders, ...signed("server", "GET", path) },
            ...anyStatus,
          });
        const server = await statuses(605, asServer);

        expect(server.filter((status) => status === 429)).toHaveLength(0);

        const complete = "/store/carts/cart_does_not_exist/complete";
        const asServerComplete = () =>
          post(complete, {}, { ...storeHeaders, ...signed("server", "POST", complete) });
        const carts = await statuses(11, asServerComplete);

        expect(carts.slice(0, 10)).not.toContain(429);
        expect(carts[10]).toBe(429);
      });

      it("refuses the 601st /store/* call in a minute from one address", async () => {
        const { address } = visitor();
        const path = "/store/regions";
        const call = () =>
          api.get(`${path}?limit=1`, {
            headers: { ...storeHeaders, ...signed(address, "GET", path) },
            ...anyStatus,
          });
        const results = await statuses(601, call);

        expect(results.slice(0, 600)).not.toContain(429);
        expect(results[600]).toBe(429);
      });

      it("limits cart completion per cart, whoever asks", async () => {
        const complete = "/store/carts/cart_per_cart/complete";
        const results = await statuses(11, () =>
          post(complete, {}, { ...storeHeaders, ...signed(visitor().address, "POST", complete) }),
        );

        expect(results.slice(0, 10)).not.toContain(429);
        expect(results[10]).toBe(429);
      });

      describe("POST /shopblok/rate-limit", () => {
        const ROUTE = "/shopblok/rate-limit";
        const ask = (body: object, headers: Record<string, string>) => post(ROUTE, body, headers);

        it("answers 403 to an unsigned or forged call", async () => {
          expect((await ask({ rule: "form", key: "7" }, {})).status).toBe(403);
          const forged = signed("203.0.113.250", "POST", "/shopblok/other");

          expect((await ask({ rule: "form", key: "7" }, forged)).status).toBe(403);
        });

        it("consumes a storefront rule for the signed address and key", async () => {
          const { address, email } = visitor();
          const key = createHash("sha256").update(email).digest("hex");
          const sign = () => signed(address, "POST", ROUTE);
          const answers: unknown[] = [];

          for (let i = 0; i < 6; i += 1)
            answers.push((await ask({ rule: "newsletter", key }, sign())).data);

          expect(answers.slice(0, 2)).toEqual([
            { allowed: true, retryAfter: 0 },
            { allowed: true, retryAfter: 0 },
          ]);
          // 2 a day per e-mail.
          expect(answers[2]).toEqual({ allowed: false, retryAfter: 86_400 });
          // Another e-mail from the same address: 5 an hour per address, counted with the above.
          const other = createHash("sha256").update(`other-${email}`).digest("hex");

          expect((await ask({ rule: "newsletter", key: other }, sign())).data).toEqual({
            allowed: false,
            retryAfter: 3_600,
          });
        });

        it("takes the storefront's rules only, and a key of its shape", async () => {
          const { address } = visitor();

          for (const body of [
            { rule: "customer-login", key: "x" },
            { rule: "store" },
            { rule: "form", key: "not a key!" },
            {},
          ]) {
            expect((await ask(body, signed(address, "POST", ROUTE))).status).toBe(400);
          }
        });

        it("enforces IP-only address caps on form and payload-reset across keys (SEC-06)", async () => {
          const formAddress = visitor().address;
          const sign = () => signed(formAddress, "POST", ROUTE);
          for (let f = 0; f < 3; f += 1) {
            for (let n = 0; n < 10; n += 1) {
              expect((await ask({ rule: "form", key: `form_${f}` }, sign())).data.allowed).toBe(
                true,
              );
            }
          }
          expect((await ask({ rule: "form", key: "form_3" }, sign())).data.allowed).toBe(false);

          const resetAddress = visitor().address;
          const signReset = () => signed(resetAddress, "POST", ROUTE);
          for (let n = 0; n < 5; n += 1) {
            const key = createHash("sha256").update(`editor${n}@example.com`).digest("hex");
            expect((await ask({ rule: "payload-reset", key }, signReset())).data.allowed).toBe(
              true,
            );
          }
          const sixth = createHash("sha256").update("editor5@example.com").digest("hex");
          expect((await ask({ rule: "payload-reset", key: sixth }, signReset())).data.allowed).toBe(
            false,
          );
        });
      });

      it("falls back to bounded memory on normal rules and fails closed (503) on admin-code-check during a Redis outage (SEC-06)", async () => {
        const warnings: string[] = [];
        // Port 1: nothing listens there, as when Medusa's Redis is down.
        const store = new RedisStore("redis://127.0.0.1:1", (message) => warnings.push(message));

        setProcessLimiter(new Limiter(store));
        try {
          const results = await statuses(15, () =>
            post("/auth/customer/emailpass/register", {
              email: visitor().email,
              password: "secret-password-1",
            }),
          );

          expect(results.slice(0, 5)).not.toContain(429);
          expect(results.slice(5)).toEqual(Array(10).fill(429));

          const { http } = getContainer().resolve(
            ContainerRegistrationKeys.CONFIG_MODULE,
          ).projectConfig;
          const adminJwt = generateJwtToken(
            {
              actor_id: "usr_outage_mfa",
              actor_type: "user",
              auth_identity_id: "auth_outage_mfa",
              app_metadata: { user_id: "usr_outage_mfa" },
            },
            { secret: http.jwtSecret, expiresIn: "1h" },
          );
          const verifyRes = await post(
            "/auth/mfa/factors/mfaf_fake/verify",
            { code: "123456" },
            { authorization: `Bearer ${adminJwt}` },
          );
          expect(verifyRes.status).toBe(503);
          expect(verifyRes.headers["retry-after"]).toBe("60");
          expect(verifyRes.data).toMatchObject({ type: "service_unavailable" });

          expect(warnings).toHaveLength(1);
          expect(warnings[0]).toMatch(/Redis cannot be reached/);
        } finally {
          await store.close();
        }
      });
    });
  },
});
