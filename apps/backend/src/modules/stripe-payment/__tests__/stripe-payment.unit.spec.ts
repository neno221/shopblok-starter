import { createHmac } from "node:crypto";

import {
  constructWebhookEventWithFallback,
  DualSecretStripeProviderService,
  webhookSecretsFrom,
} from "../service";

const PRIMARY = "whsec_primary_test_secret_123456";
const PREVIOUS = "whsec_previous_test_secret_654321";

function signStripeHeader(payload: string, secret: string, t = Math.floor(Date.now() / 1000)) {
  const sig = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return `t=${t},v1=${sig}`;
}

describe("DualSecretStripeProviderService (M9 T141, GAP-02)", () => {
  const payloadObj = { id: "evt_test_1", type: "payment_intent.succeeded", data: { object: {} } };
  const rawPayload = JSON.stringify(payloadObj);

  it("normalizes, trims, and deduplicates webhook signing secrets", () => {
    expect(webhookSecretsFrom({ webhookSecret: ` ${PRIMARY} ` })).toEqual([PRIMARY]);
    expect(
      webhookSecretsFrom({ webhookSecret: ` ${PRIMARY} `, webhookSecretPrevious: ` ${PREVIOUS} ` }),
    ).toEqual([PRIMARY, PREVIOUS]);
    expect(webhookSecretsFrom({ webhookSecret: PRIMARY, webhookSecretPrevious: PRIMARY })).toEqual([
      PRIMARY,
    ]);
    expect(webhookSecretsFrom({ webhookSecret: " ", webhookSecretPrevious: "" })).toEqual([]);
  });

  it("exposes identifier 'stripe' so Medusa registers pp_stripe_stripe on /hooks/payment/stripe_stripe", () => {
    expect(DualSecretStripeProviderService.identifier).toBe("stripe");
  });

  it("verifies webhooks signed with primary or previous secret via real Stripe SDK", () => {
    const provider = new DualSecretStripeProviderService(
      {},
      {
        apiKey: "sk_test_fake",
        webhookSecret: PRIMARY,
        webhookSecretPrevious: PREVIOUS,
        capture: false,
        automaticPaymentMethods: true,
      },
    );

    const primaryEvent = provider.constructWebhookEvent({
      data: payloadObj,
      rawData: rawPayload,
      headers: { "stripe-signature": signStripeHeader(rawPayload, PRIMARY) },
    });
    expect(primaryEvent.id).toBe("evt_test_1");

    const previousEvent = provider.constructWebhookEvent({
      data: payloadObj,
      rawData: rawPayload,
      headers: { "stripe-signature": signStripeHeader(rawPayload, PREVIOUS) },
    });
    expect(previousEvent.id).toBe("evt_test_1");

    expect(() =>
      provider.constructWebhookEvent({
        data: payloadObj,
        rawData: rawPayload,
        headers: { "stripe-signature": signStripeHeader(rawPayload, "whsec_unknown_wrong_secret") },
      }),
    ).toThrow(/constructWebhookEvent/);
  });

  it("rejects previous secret once STRIPE_WEBHOOK_SECRET_PREVIOUS is retired/unset", () => {
    const provider = new DualSecretStripeProviderService(
      {},
      {
        apiKey: "sk_test_fake",
        webhookSecret: PRIMARY,
        capture: false,
        automaticPaymentMethods: true,
      },
    );

    expect(() =>
      provider.constructWebhookEvent({
        data: payloadObj,
        rawData: rawPayload,
        headers: { "stripe-signature": signStripeHeader(rawPayload, PREVIOUS) },
      }),
    ).toThrow(/constructWebhookEvent/);
  });

  it("fails closed when no webhook secret is configured", () => {
    expect(() =>
      constructWebhookEventWithFallback(
        jest.fn(),
        { data: {}, rawData: rawPayload, headers: {} },
        { webhookSecret: "  " },
        (msg, err) => new Error(`${msg}: ${err.message}`),
      ),
    ).toThrow(/not configured/);
  });

  it("does not fall back to webhookSecretPrevious on non-signature errors such as SyntaxError (Opt-1)", () => {
    const constructEvent = jest.fn(() => {
      throw new SyntaxError("Unexpected token in JSON");
    });
    expect(() =>
      constructWebhookEventWithFallback(
        constructEvent,
        { data: {}, rawData: "{bad json", headers: { "stripe-signature": "t=1,v1=abc" } },
        { webhookSecret: PRIMARY, webhookSecretPrevious: PREVIOUS },
        (msg, err) => new Error(`${msg}: ${err.message}`),
      ),
    ).toThrow(/Unexpected token in JSON/);
    expect(constructEvent).toHaveBeenCalledTimes(1);
    expect(constructEvent).toHaveBeenCalledWith("{bad json", "t=1,v1=abc", PRIMARY);
  });
});
