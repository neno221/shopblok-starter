import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

// ADR 0004's expiry hang (fixed by `patches/next@16.4.6.patch`, a backport of Next 16.5.0's fix).
// When a prerender reads a `"use cache"` entry from the Resume Data Cache, Next wraps the entry's
// stream so the prerender's cache signal counts the read as open until the stream is read to its
// end. In Next 16.4.6 the read ended only on the stream's end, never on an error or a cancel, so an
// entry whose function had thrown (Medusa down) kept the count above zero: `cacheReady()` never
// resolved, the page's regeneration never finished, and every later request for that page joined
// it, until a restart. This test runs the installed Next's own function, so it fails if the patch
// is not applied, and it keeps checking the fix when Next is upgraded (16.5.0 has it).
//
// If Next renames or drops `createTrackedReadableStream`, the extraction below fails: check the
// expiry check in `e2e/outage.spec.ts` (e2e-remote runs it) and delete this file or point it at the
// new function.

type CacheSignal = { endRead: () => void };
type Tracked = (
  stream: ReadableStream<Uint8Array>,
  signal: CacheSignal,
) => ReadableStream<Uint8Array>;

/** Both of Next's builds carry the function: the storefront's bundle takes the ESM one. */
const BUILDS = [
  "next/dist/server/use-cache/use-cache-wrapper.js",
  "next/dist/esm/server/use-cache/use-cache-wrapper.js",
];

function installedTrackedReadableStream(build: string): Tracked {
  const require = createRequire(import.meta.url);
  const file = require.resolve(build);
  const source = readFileSync(file, "utf8");
  const start = source.indexOf("function createTrackedReadableStream(");
  if (start === -1)
    throw new Error(`${file} has no createTrackedReadableStream (see this file's header)`);
  // A top-level function in Next's compiled output ends with a `}` at the start of a line.
  const end = source.indexOf("\n}\n", start);
  if (end === -1) throw new Error(`createTrackedReadableStream in ${file} has no end`);
  const fn = source.slice(start, end + 2);
  // Next's own code, from node_modules: no input of ours reaches it.
  return new Function(`${fn}\nreturn createTrackedReadableStream;`)() as Tracked;
}

function signal() {
  return { endRead: vi.fn() };
}

const bytes = (text: string) => new TextEncoder().encode(text);

describe.each(BUILDS)(
  "Next's tracked read of a cached entry, %s (ADR 0004's expiry hang)",
  (build) => {
    const track = installedTrackedReadableStream(build);

    it("ends the read once when the entry's stream ends", async () => {
      const cacheSignal = signal();
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes("entry"));
          controller.close();
        },
      });
      const text = await new Response(track(source, cacheSignal)).text();
      expect(text).toBe("entry");
      expect(cacheSignal.endRead).toHaveBeenCalledTimes(1);
    });

    it("ends the read once when the entry's stream errors (a function that threw)", async () => {
      const cacheSignal = signal();
      const failure = new Error("Medusa did not answer");
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes("partial"));
          controller.error(failure);
        },
      });
      const reader = track(source, cacheSignal).getReader();
      await expect(
        (async () => {
          for (;;) if ((await reader.read()).done) return;
        })(),
      ).rejects.toBe(failure);
      expect(cacheSignal.endRead).toHaveBeenCalledTimes(1);
    });

    it("ends the read once when the reader cancels it, and not again", async () => {
      const cacheSignal = signal();
      const cancelled = vi.fn();
      const source = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.enqueue(bytes("more"));
        },
        cancel: cancelled,
      });
      const reader = track(source, cacheSignal).getReader();
      await reader.read();
      await reader.cancel("done with it");
      expect(cancelled).toHaveBeenCalledWith("done with it");
      expect(cacheSignal.endRead).toHaveBeenCalledTimes(1);
    });
  },
);
