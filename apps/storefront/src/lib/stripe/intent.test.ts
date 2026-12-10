import { afterEach, describe, expect, it, vi } from "vitest";
import { readIntent, secretFits } from "./intent";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("secretFits", () => {
  it("matches a valid PaymentIntent id with its own client secret", () => {
    expect(secretFits("pi_123AbC", "pi_123AbC_secret_xyz987")).toBe(true);
    expect(secretFits("pi_123AbC", "pi_other_secret_xyz987")).toBe(false);
    expect(secretFits("pm_123", "pm_123_secret_xyz")).toBe(false);
    expect(secretFits("pi_123", "pi_123_secret_bad space")).toBe(false);
  });
});

describe("readIntent (M9 LOG-05)", () => {
  it("reads the status and last payment error from Stripe", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: "pi_1",
            status: "requires_payment_method",
            last_payment_error: { message: "Your card was declined." },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "de")).toEqual({
      status: "requires_payment_method",
      reason: "Your card was declined.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe(
      "https://api.stripe.com/v1/payment_intents/pi_1?client_secret=pi_1_secret_abc",
    );
    expect(init.headers).toEqual({
      authorization: "Bearer pk_test_1",
      "accept-language": "de",
    });
  });

  it("returns null on non-2xx HTTP answers or mismatched intent payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("server error", { status: 503 })),
    );
    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "en")).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ id: "pi_other", status: "requires_capture" }), {
            status: 200,
          }),
      ),
    );
    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "en")).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("null", { status: 200 })),
    );
    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "en")).toBeNull();
  });

  it("returns null instead of throwing on fetch network errors, timeouts, or malformed JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "en")).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }),
    );
    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "en")).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>502 Bad Gateway</html>", { status: 200 })),
    );
    expect(await readIntent("pk_test_1", "pi_1", "pi_1_secret_abc", "en")).toBeNull();
  });
});
