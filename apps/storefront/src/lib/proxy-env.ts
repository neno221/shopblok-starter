// M9 T133 (ARCH-07) & T140 (SEC-22): narrow environment reader restricted by ESLint strictly to
// `proxy.ts` and its four proxy helper modules (`proxy-market-map.ts`, `proxy-redirects.ts`,
// `proxy-staff-session.ts`, `static-csp.ts`).
// Never imports `"server-only"`, `react`/`taint.ts`, `zod`, Payload, or Medusa SDK — keeping the
// proxy bundle minimal and letting `server-env.ts` / `env.ts` enforce `"server-only"`.
import {
  designSystemGated,
  firstUserClosed,
  protectionBypassHeaders,
  type RawEnv,
} from "./env-shared";

export type ProxyEnv = Pick<
  RawEnv,
  | "NODE_ENV"
  | "DEPLOY_ENV"
  | "VERCEL_ENV"
  | "NEXT_PHASE"
  | "NEXT_PUBLIC_BASE_URL"
  | "VERCEL_URL"
  | "VERCEL_AUTOMATION_BYPASS_SECRET"
  | "PAYLOAD_SECRET"
  | "DESIGN_SYSTEM_ENABLED"
  | "CSP_MODE"
  | "SHOPBLOK_CSP_HEADER"
  | "SHOPBLOK_CSP_POLICY"
  | "SHOPBLOK_CSP_NONCE_POLICY"
>;

/** Live proxy environment reader (literal `process.env.NAME` expressions for build-time inlining). */
export const proxyEnv: ProxyEnv = {
  get NODE_ENV() {
    return process.env.NODE_ENV;
  },
  get DEPLOY_ENV() {
    return process.env.DEPLOY_ENV;
  },
  get VERCEL_ENV() {
    return process.env.VERCEL_ENV;
  },
  get NEXT_PHASE() {
    return process.env.NEXT_PHASE;
  },
  get NEXT_PUBLIC_BASE_URL() {
    return process.env.NEXT_PUBLIC_BASE_URL;
  },
  get VERCEL_URL() {
    return process.env.VERCEL_URL;
  },
  get VERCEL_AUTOMATION_BYPASS_SECRET() {
    return process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  },
  get PAYLOAD_SECRET() {
    return process.env.PAYLOAD_SECRET;
  },
  get DESIGN_SYSTEM_ENABLED() {
    return process.env.DESIGN_SYSTEM_ENABLED;
  },
  get CSP_MODE() {
    return process.env.CSP_MODE;
  },
  get SHOPBLOK_CSP_HEADER() {
    return process.env.SHOPBLOK_CSP_HEADER;
  },
  get SHOPBLOK_CSP_POLICY() {
    return process.env.SHOPBLOK_CSP_POLICY;
  },
  get SHOPBLOK_CSP_NONCE_POLICY() {
    return process.env.SHOPBLOK_CSP_NONCE_POLICY;
  },
};

export { designSystemGated, firstUserClosed, protectionBypassHeaders };
