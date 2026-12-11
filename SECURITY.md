# Security Policy

## Supported Versions

`shopblok-starter` is a starter template maintained on the `main` branch. Security fixes are applied to `main` only.

| Branch / Release       | Supported               |
| ---------------------- | ----------------------- |
| `main` (latest commit) | Yes                     |
| Older commits / forks  | No — update from `main` |

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Please report suspected vulnerabilities privately using [GitHub Security Advisories](https://github.com/neno221/shopblok-starter/security/advisories/new) on `neno221/shopblok-starter`.

Include as much of the following as you can so we can reproduce and fix the issue quickly:

- A clear description of the vulnerability and its potential impact.
- Affected file path(s), route(s), or configuration(s).
- Step-by-step reproduction instructions or a minimal proof of concept.
- Any suggested remediation or mitigation, if known.

Never include live API keys, production credentials, or personal customer data in a report.

## Response Expectations

- **Acknowledgement:** within 3 business days.
- **Triage & assessment:** within 7 business days, including severity classification and expected remediation plan.
- **Fix & disclosure:** we coordinate fix release and advisory publication once a patch is verified on `main`.

## Scope

In scope:

- Storefront (`apps/storefront`), Medusa backend (`apps/backend`), shared workspace packages (`packages/*`), operational scripts (`scripts/*`), container configuration (`apps/backend/Dockerfile`, `infra/`, `.railway/`), and CI workflows (`.github/`).

Out of scope:

- Vulnerabilities solely in upstream frameworks or hosting platforms (report those upstream to Medusa, Next.js, Payload CMS, Stripe, Railway, Vercel, Neon, or Cloudflare, though we welcome a private note if a workaround or pin bump is needed here).
- Findings that require an already-compromised admin/host environment or leaked secrets outside this repository.
