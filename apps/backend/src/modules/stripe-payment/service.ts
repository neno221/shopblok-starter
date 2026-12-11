import type { ProviderWebhookPayload } from "@medusajs/framework/types";
import StripePaymentProvider from "@medusajs/medusa/payment-stripe";

/**
 * Options for the dual-secret Stripe payment provider wrapper (M9 T141, GAP-02).
 * Extends `@medusajs/medusa/payment-stripe`'s options with an optional `webhookSecretPrevious`
 * so Stripe webhook signing secrets can be rotated with zero rejected events across deploys.
 */
export type DualSecretStripeOptions = {
  apiKey: string;
  webhookSecret: string;
  webhookSecretPrevious?: string;
  capture?: boolean;
  automaticPaymentMethods?: boolean;
  apiVersion?: string;
  paymentDescription?: string;
  asyncPaymentMethodTypes?: string[];
};

export type StripeWebhookEvent = {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
};

type StripeConstructEventFn = (
  payload: string | Buffer,
  header: string | Buffer | Array<string>,
  secret: string,
) => StripeWebhookEvent;

type StripeProviderInstance = {
  options_: DualSecretStripeOptions;
  stripe_: {
    webhooks: {
      constructEvent: StripeConstructEventFn;
    };
  };
  constructWebhookEvent(data: ProviderWebhookPayload["payload"]): StripeWebhookEvent;
  buildError(message: string, error: Error): Error;
};

type StripeProviderCtor = {
  identifier: string;
  validateOptions(options: DualSecretStripeOptions): void;
  new (cradle: Record<string, unknown>, options: DualSecretStripeOptions): StripeProviderInstance;
};

const BaseStripeProvider = (StripePaymentProvider.services as unknown as StripeProviderCtor[]).find(
  (service) => service.identifier === "stripe",
);

if (BaseStripeProvider === undefined) {
  throw new Error(
    "@medusajs/medusa/payment-stripe did not export a service with identifier 'stripe'",
  );
}

/** Trimmed, non-empty, deduplicated webhook signing secrets in verification priority order. */
export function webhookSecretsFrom(options: {
  webhookSecret?: string;
  webhookSecretPrevious?: string;
}): string[] {
  const unique = new Set<string>();
  for (const candidate of [options.webhookSecret, options.webhookSecretPrevious]) {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (trimmed !== "") unique.add(trimmed);
    }
  }
  return [...unique];
}

function isStripeSignatureError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "StripeSignatureVerificationError" ||
    (error as { type?: unknown }).type === "StripeSignatureVerificationError"
  );
}

/**
 * Pure dual-secret webhook event verifier (GAP-02): verifies against `webhookSecret` first and
 * falls back to `webhookSecretPrevious` strictly on `StripeSignatureVerificationError` during a
 * zero-downtime rotation window.
 */
export function constructWebhookEventWithFallback(
  constructEvent: StripeConstructEventFn,
  data: ProviderWebhookPayload["payload"],
  options: { webhookSecret?: string; webhookSecretPrevious?: string },
  buildError: (message: string, error: Error) => Error,
): StripeWebhookEvent {
  const signature = data.headers["stripe-signature"];
  const secrets = webhookSecretsFrom(options);
  if (secrets.length === 0) {
    throw buildError(
      "An error occurred in constructWebhookEvent",
      new Error("Stripe webhook secret is not configured"),
    );
  }
  let lastError: unknown;
  for (const secret of secrets) {
    try {
      return constructEvent(
        data.rawData as string | Buffer,
        signature as string | Buffer | Array<string>,
        secret,
      );
    } catch (error) {
      lastError = error;
      if (!isStripeSignatureError(error)) break;
    }
  }
  throw buildError(
    "An error occurred in constructWebhookEvent",
    lastError instanceof Error ? lastError : new Error(String(lastError)),
  );
}

/**
 * Thin wrapper around Medusa's stock `StripeProviderService` (`identifier = "stripe"`, registered
 * as `pp_stripe_stripe` at `/hooks/payment/stripe_stripe`) adding `STRIPE_WEBHOOK_SECRET_PREVIOUS`
 * fallback verification during zero-downtime secret rotation (M9 T141, GAP-02).
 */
export class DualSecretStripeProviderService extends BaseStripeProvider {
  static identifier = "stripe";

  static validateOptions(options: DualSecretStripeOptions): void {
    BaseStripeProvider!.validateOptions(options);
  }

  constructor(cradle: Record<string, unknown>, options: DualSecretStripeOptions) {
    super(cradle, options);
  }

  override constructWebhookEvent(data: ProviderWebhookPayload["payload"]): StripeWebhookEvent {
    return constructWebhookEventWithFallback(
      (rawData, sig, secret) => this.stripe_.webhooks.constructEvent(rawData, sig, secret),
      data,
      this.options_,
      (message, error) => this.buildError(message, error),
    );
  }
}
