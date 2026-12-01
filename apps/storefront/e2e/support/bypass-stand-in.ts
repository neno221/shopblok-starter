// M7 T118 (D136 (3)): a local stand-in for Vercel's Deployment Protection, so the remote mode's
// bypass path is proved without a Vercel project. Run with Node (it strips the types itself):
//
//   VERCEL_AUTOMATION_BYPASS_SECRET=… node apps/storefront/e2e/support/bypass-stand-in.ts \
//     --listen 8200 --upstream http://127.0.0.1:8100 --foreign 8201
//
// The **target** (`--listen`, on 127.0.0.1) answers 401 to any request without its cookie, as a
// protected deployment does. A request with `x-vercel-protection-bypass` equal to the secret passes,
// and with `x-vercel-set-bypass-cookie: true` it also gets the cookie (`_vercel_jwt`, HttpOnly,
// SameSite=Lax), as Vercel's automation bypass does; a wrong secret is a 401. Every other request
// must carry the cookie, and is passed to `--upstream` (`next start`) with its Host kept. It counts
// the requests that carried the secret: `GET /__stand-in/seen` answers them (no cookie needed).
//
// The **foreign origin** (`--foreign`, as `localhost`, a host of its own, so the target's cookie is
// never the browser's to send there) answers 200 to anything, with CORS open, and records whether a
// request carried the secret's header or the target's cookie: `GET /__seen` answers them.
// `e2e/remote-bypass.spec.ts` reads both; it never runs without this stand-in.
import { randomBytes } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage } from "node:http";

const COOKIE = "_vercel_jwt";

function option(name: string): string {
  const at = process.argv.indexOf(`--${name}`);
  const value = at >= 0 ? process.argv[at + 1] : undefined;
  if (value === undefined || value === "")
    throw new Error(`bypass-stand-in: --${name} is required`);
  return value;
}

const secret = (process.env["VERCEL_AUTOMATION_BYPASS_SECRET"] ?? "").trim();
if (secret === "") throw new Error("bypass-stand-in: set VERCEL_AUTOMATION_BYPASS_SECRET");
const listen = Number(option("listen"));
const foreign = Number(option("foreign"));
const upstream = new URL(option("upstream"));
const token = randomBytes(24).toString("hex");

type Seen = { path: string; method: string; setCookie: boolean };
const withSecret: Seen[] = [];
const foreignSeen: { path: string; bypassHeader: boolean; targetCookie: boolean }[] = [];

const cookieOf = (request: IncomingMessage): string | undefined =>
  (request.headers.cookie ?? "")
    .split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === COOKIE)?.[1];

createServer((request, response) => {
  const path = request.url ?? "/";
  if (path === "/__stand-in/seen") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ withSecret }));
    return;
  }
  const given = request.headers["x-vercel-protection-bypass"];
  let setCookie = false;
  if (given !== undefined) {
    const ok = given === secret;
    setCookie = ok && request.headers["x-vercel-set-bypass-cookie"] === "true";
    withSecret.push({ path, method: request.method ?? "GET", setCookie });
    if (!ok) {
      response.writeHead(401, { "content-type": "text/plain" });
      response.end("Authentication Required (a wrong bypass secret)");
      return;
    }
  } else if (cookieOf(request) !== token) {
    response.writeHead(401, { "content-type": "text/plain" });
    response.end("Authentication Required");
    return;
  }
  const headers = { ...request.headers };
  delete headers["x-vercel-protection-bypass"];
  delete headers["x-vercel-set-bypass-cookie"];
  const forward = httpRequest(
    {
      hostname: upstream.hostname,
      port: upstream.port,
      method: request.method,
      path,
      headers,
    },
    (answer) => {
      const out = { ...answer.headers };
      if (setCookie) {
        const own = `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax`;
        const upstreamCookies = out["set-cookie"] ?? [];
        out["set-cookie"] = [...upstreamCookies, own];
      }
      response.writeHead(answer.statusCode ?? 502, out);
      answer.pipe(response);
    },
  );
  forward.on("error", (error) => {
    response.writeHead(502, { "content-type": "text/plain" });
    response.end(`bypass-stand-in: ${error.message}`);
  });
  request.pipe(forward);
}).listen(listen, "127.0.0.1");

createServer((request, response) => {
  const path = request.url ?? "/";
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
  };
  if (path === "/__seen") {
    response.writeHead(200, { "content-type": "application/json", ...cors });
    response.end(JSON.stringify({ seen: foreignSeen }));
    return;
  }
  foreignSeen.push({
    path,
    bypassHeader: request.headers["x-vercel-protection-bypass"] !== undefined,
    targetCookie: cookieOf(request) !== undefined,
  });
  response.writeHead(200, { "content-type": "text/html; charset=utf-8", ...cors });
  response.end("<!doctype html><title>foreign</title><p>a foreign origin</p>");
}).listen(foreign); // Every address: `localhost` may resolve to ::1 or 127.0.0.1.

console.log(
  `bypass-stand-in: target http://127.0.0.1:${listen} -> ${upstream.origin}, foreign origin http://localhost:${foreign}`,
);
