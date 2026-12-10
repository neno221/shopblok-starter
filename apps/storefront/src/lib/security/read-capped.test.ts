import { describe, expect, it } from "vitest";
import { readCappedBytes, readCappedText } from "./read-capped";

describe("readCappedBytes / readCappedText (M9 T133)", () => {
  it("reads a small body within limit and timeout", async () => {
    const request = new Request("https://shop.example/next/csp-report", {
      method: "POST",
      body: '{"ok":true}',
    });
    expect(await readCappedText(request, 1024, 1000)).toEqual({ ok: true, body: '{"ok":true}' });
  });

  it("rejects malformed or oversized Content-Length before reading", async () => {
    const bad = new Request("https://shop.example/test", {
      method: "POST",
      headers: { "content-length": "12abc" },
      body: "hi",
    });
    expect(await readCappedBytes(bad, 1024, 1000)).toEqual({ ok: false, reason: "bad-length" });

    const big = new Request("https://shop.example/test", {
      method: "POST",
      headers: { "content-length": "2048" },
      body: "hi",
    });
    expect(await readCappedBytes(big, 1024, 1000)).toEqual({ ok: false, reason: "too-large" });
  });

  it("returns too-large when streamed bytes exceed the cap without Content-Length", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(60));
        controller.enqueue(new Uint8Array(60));
        controller.close();
      },
    });
    const request = new Request("https://shop.example/test", {
      method: "POST",
      body: stream,
      // @ts-expect-error Node fetch requires duplex for streamed Request bodies
      duplex: "half",
    });
    expect(await readCappedBytes(request, 100, 1000)).toEqual({ ok: false, reason: "too-large" });
  });

  it("returns timeout when a stream stalls past the deadline", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start() {
        // Never enqueue or close.
      },
    });
    const request = new Request("https://shop.example/test", {
      method: "POST",
      body: stream,
      // @ts-expect-error Node fetch requires duplex for streamed Request bodies
      duplex: "half",
    });
    expect(await readCappedBytes(request, 100, 25)).toEqual({ ok: false, reason: "timeout" });
  });

  it("returns read-error cleanly when request.body is already locked (Opt-8)", async () => {
    const request = new Request("https://shop.example/test", {
      method: "POST",
      body: "already-locked",
    });
    const lock = request.body!.getReader();
    try {
      expect(await readCappedBytes(request, 1024, 1000)).toEqual({
        ok: false,
        reason: "read-error",
      });
    } finally {
      lock.releaseLock();
    }
  });
});
