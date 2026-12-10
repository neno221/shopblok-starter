import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";

const runCapture = jest.fn();
jest.mock("@medusajs/medusa/core-flows", () => ({
  capturePaymentWorkflow: jest.fn(() => ({ run: runCapture })),
}));

import { staleUncaptured, UNCAPTURED_AFTER_MS } from "../../jobs/uncaptured-payments";
import captureOnShipment, {
  isTransientCaptureError,
  uncapturedStripePayments,
} from "../capture-on-shipment";

const STRIPE = "pp_stripe_stripe";

describe("capture on shipment (M6 D118, M9 D173)", () => {
  beforeEach(() => {
    runCapture.mockReset();
  });

  it("captures only Stripe payments not captured or canceled yet", () => {
    const payments = [
      { id: "pay_1", provider_id: STRIPE },
      { id: "pay_2", provider_id: STRIPE, captured_at: "2026-11-20T00:00:00Z" },
      { id: "pay_3", provider_id: STRIPE, canceled_at: "2026-11-20T00:00:00Z" },
      { id: "pay_4", provider_id: "pp_system_default" },
      null,
    ];
    expect(uncapturedStripePayments(payments).map((p) => p.id)).toEqual(["pay_1"]);
  });

  it("classifies transient Stripe/network/5xx errors as retriable and permanent errors as non-retriable", () => {
    for (const transient of [
      Object.assign(new Error("connection"), { type: "StripeConnectionError" }),
      Object.assign(new Error("api"), { type: "StripeAPIError", statusCode: 503 }),
      Object.assign(new Error("rate limit"), { type: "StripeRateLimitError", statusCode: 429 }),
      Object.assign(new Error("lock"), { code: "lock_timeout" }),
      Object.assign(new Error("timeout"), { cause: { code: "ETIMEDOUT" } }),
      Object.assign(new Error("conflict"), { statusCode: 409 }),
      new Error(
        "An error occurred in capturePayment: An error occurred with our connection to Stripe.",
      ),
      new Error("An error occurred in capturePayment: Request aborted due to timeout."),
      new Error(
        "An error occurred in capturePayment: This PaymentIntent could not be captured because it has a status of processing.",
      ),
    ]) {
      expect(isTransientCaptureError(transient)).toBe(true);
    }

    for (const permanent of [
      new MedusaError(MedusaError.Types.INVALID_DATA, "You cannot capture more than authorized."),
      new MedusaError(MedusaError.Types.NOT_FOUND, "Payment not found"),
      new MedusaError(MedusaError.Types.NOT_ALLOWED, "Not allowed"),
      Object.assign(new Error("declined"), { type: "StripeCardError", statusCode: 402 }),
      Object.assign(new Error("invalid"), {
        type: "StripeInvalidRequestError",
        statusCode: 400,
        code: "charge_expired_for_capture",
      }),
      Object.assign(new Error("auth"), { type: "StripeAuthenticationError", statusCode: 401 }),
      Object.assign(new Error("missing"), { statusCode: 404 }),
      new Error(
        "An error occurred in capturePayment: This PaymentIntent could not be captured because it has a status of canceled.",
      ),
      new Error(
        "An error occurred in capturePayment: This PaymentIntent could not be captured because it has a status of requires_action.",
      ),
      new Error(
        "An error occurred in capturePayment: This PaymentIntent could not be captured because it has a status of requires_confirmation.",
      ),
      new Error(
        "An error occurred in capturePayment: This PaymentIntent's authorization has expired.",
      ),
      new Error("An error occurred in capturePayment: Charge ch_1 has already been captured."),
      new Error("An error occurred in capturePayment: No such payment_intent: 'pi_missing'."),
      new Error("An error occurred in capturePayment: Invalid API Key provided."),
      new Error("An error occurred in capturePayment: You did not provide an API key."),
      new Error(
        "An error occurred in capturePayment: The provided key does not have the required permissions for this endpoint.",
      ),
      new Error("An error occurred in capturePayment: Your card was declined."),
    ]) {
      expect(isTransientCaptureError(permanent)).toBe(false);
    }
  });

  const makeContainer = (payments: { id: string; provider_id: string }[]) => {
    const logger = { info: jest.fn(), error: jest.fn() };
    const query = {
      graph: jest.fn().mockResolvedValue({
        data: [
          {
            id: "ful_1",
            order: {
              id: "ord_1",
              payment_collections: [{ payments }],
            },
          },
        ],
      }),
    };
    const container = {
      resolve: (key: string) => {
        if (key === ContainerRegistrationKeys.LOGGER) return logger;
        if (key === ContainerRegistrationKeys.QUERY) return query;
        throw new Error(`unexpected resolve ${key}`);
      },
    };
    return { container, logger };
  };

  it("re-throws transient Stripe errors so Medusa's Redis event bus retries (M9 D173)", async () => {
    const { container, logger } = makeContainer([
      { id: "pay_1", provider_id: STRIPE },
      { id: "pay_2", provider_id: STRIPE },
    ]);
    const transient = new Error(
      "An error occurred in capturePayment: An error occurred with our connection to Stripe.",
    );
    runCapture.mockRejectedValueOnce(transient).mockResolvedValueOnce({});

    await expect(
      captureOnShipment({ event: { data: { id: "ful_1" } }, container } as never),
    ).rejects.toThrow(transient);

    // Remaining uncaptured payments are still attempted before re-throwing.
    expect(runCapture).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("transient; retrying"));
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Captured payment pay_2"));
  });

  it("logs and does not re-throw permanent capture errors", async () => {
    const { container, logger } = makeContainer([{ id: "pay_1", provider_id: STRIPE }]);
    runCapture.mockRejectedValueOnce(
      new Error(
        "An error occurred in capturePayment: This PaymentIntent's authorization has expired.",
      ),
    );

    await expect(
      captureOnShipment({ event: { data: { id: "ful_1" } }, container } as never),
    ).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("permanent"));
  });
});

describe("uncaptured payments after 6 days (M6 D118)", () => {
  const now = new Date("2026-11-25T12:00:00Z");
  const at = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it("names a Stripe payment waiting 6 days or more, and nothing younger", () => {
    const payments = [
      { id: "old", provider_id: STRIPE, created_at: at(UNCAPTURED_AFTER_MS) },
      { id: "young", provider_id: STRIPE, created_at: at(UNCAPTURED_AFTER_MS - 60_000) },
      {
        id: "done",
        provider_id: STRIPE,
        created_at: at(UNCAPTURED_AFTER_MS * 2),
        captured_at: at(0),
      },
      { id: "system", provider_id: "pp_system_default", created_at: at(UNCAPTURED_AFTER_MS * 2) },
    ];
    expect(staleUncaptured(payments, now).map((p) => p.id)).toEqual(["old"]);
  });
});
