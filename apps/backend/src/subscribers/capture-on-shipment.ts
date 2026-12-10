import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { capturePaymentWorkflow } from "@medusajs/medusa/core-flows";

import { STRIPE_PROVIDER_ID } from "../config/modules";

type PaymentRow = {
  id: string;
  provider_id: string;
  captured_at?: string | Date | null;
  canceled_at?: string | Date | null;
};

const PERMANENT_MEDUSA_TYPES = new Set<string>([
  MedusaError.Types.INVALID_DATA,
  MedusaError.Types.NOT_FOUND,
  MedusaError.Types.NOT_ALLOWED,
  MedusaError.Types.UNAUTHORIZED,
  MedusaError.Types.DUPLICATE_ERROR,
]);

const PERMANENT_STRIPE_TYPES = new Set<string>([
  "StripeCardError",
  "StripeInvalidRequestError",
  "StripeAuthenticationError",
  "StripePermissionError",
  "StripeIdempotencyError",
  "card_error",
  "invalid_request_error",
  "authentication_error",
  "permission_error",
  "idempotency_error",
]);

const TRANSIENT_STRIPE_TYPES = new Set<string>([
  "StripeConnectionError",
  "StripeAPIError",
  "StripeRateLimitError",
  "api_connection_error",
  "api_error",
  "rate_limit_error",
]);

const PERMANENT_STRIPE_CODES = new Set<string>([
  "payment_intent_unexpected_state",
  "charge_already_captured",
  "charge_expired_for_capture",
  "resource_missing",
  "amount_too_large",
  "api_key_expired",
]);

const TRANSIENT_CODES = new Set<string>([
  "lock_timeout",
  "rate_limit",
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "EAI_AGAIN",
  "ENOTFOUND",
  "EPIPE",
  "ECONNABORTED",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

const PERMANENT_MESSAGE_PATTERN =
  /already\s+(?:been\s+)?captured|has\s+expired|authorization\s+expired|expired\s+for\s+capture|status\s+of\s+(?:canceled|requires_payment_method|requires_action|requires_confirmation|succeeded)|no\s+such\s+(?:payment_intent|charge)|invalid\s+api\s+key|expired\s+api\s+key|did\s+not\s+provide\s+an\s+api\s+key|does\s+not\s+have\s+the\s+required\s+permissions|card\s+was\s+declined|cannot\s+capture\s+more\s+than|payment_intent_unexpected_state|charge_already_captured|charge_expired_for_capture|resource_missing|amount_too_large/i;

/**
 * Whether a capture failure is transient and should be re-thrown so Medusa's Redis event bus can
 * retry before Stripe's ~7-day authorization window expires (M9 D173 / LOG-13).
 *
 * `@medusajs/payment-stripe` flattens Stripe SDK errors via `StripeBase.buildError` into plain
 * `Error` instances whose message retains Stripe's text, so both structured error metadata
 * (`MedusaError.type`, Stripe `type`/`code`/`statusCode`, `cause`/`raw`) and wrapped messages are
 * checked. Known permanent failures return `false`; transient network/rate-limit/5xx and ambiguous
 * errors default to `true` so retriable captures are never silently dropped.
 */
export function isTransientCaptureError(error: unknown): boolean {
  const candidates: Record<string, unknown>[] = [];
  let cursor: unknown = error;
  for (let depth = 0; depth < 4 && typeof cursor === "object" && cursor !== null; depth += 1) {
    const record = cursor as Record<string, unknown>;
    candidates.push(record);
    if (typeof record.raw === "object" && record.raw !== null) {
      candidates.push(record.raw as Record<string, unknown>);
    }
    cursor = record.cause;
  }

  for (const entry of candidates) {
    const type = typeof entry.type === "string" ? entry.type : undefined;
    if (type !== undefined) {
      if (PERMANENT_MEDUSA_TYPES.has(type) || PERMANENT_STRIPE_TYPES.has(type)) return false;
      if (TRANSIENT_STRIPE_TYPES.has(type)) return true;
    }
    const code = typeof entry.code === "string" ? entry.code : undefined;
    if (code !== undefined) {
      if (PERMANENT_STRIPE_CODES.has(code)) return false;
      if (TRANSIENT_CODES.has(code)) return true;
    }
    const status =
      typeof entry.statusCode === "number"
        ? entry.statusCode
        : typeof entry.status === "number"
          ? entry.status
          : undefined;
    if (status !== undefined) {
      if (status === 408 || status === 409 || status === 429 || status >= 500) return true;
      if (status >= 400 && status < 500) return false;
    }
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown } | null)?.message === "string"
        ? (error as { message: string }).message
        : String(error);
  return !PERMANENT_MESSAGE_PATTERN.test(message);
}

/** The order's Stripe payments that are authorised and not captured or canceled yet. */
export function uncapturedStripePayments(payments: readonly (PaymentRow | null)[]): PaymentRow[] {
  return payments.flatMap((payment) =>
    payment &&
    payment.provider_id === STRIPE_PROVIDER_ID &&
    !payment.captured_at &&
    !payment.canceled_at
      ? [payment]
      : [],
  );
}

/**
 * Capture when the order ships (M6 D118, SPEC §10.1; M9 D173): Stripe authorises at the order
 * (`capture: false`), and the first shipment (`shipment.created`, a fulfillment marked shipped)
 * captures the whole authorised amount, so a shop charges for what it sends. Medusa Admin's own
 * "Capture" stays for anything else (an order picked up, a partial capture). "Pay later"
 * (`pp_system_default`) is never captured here: nothing was paid. Transient Stripe/network
 * failures are re-thrown so Medusa's Redis event bus retries before auth expiry; permanent
 * failures are logged for manual follow-up. `jobs/uncaptured-payments.ts` names an order left
 * uncaptured for 6 days, before a card's authorisation lapses at about 7.
 */
export default async function captureOnShipment({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: fulfillments } = (await query.graph({
    entity: "fulfillment",
    fields: [
      "id",
      "order.id",
      "order.payment_collections.payments.id",
      "order.payment_collections.payments.provider_id",
      "order.payment_collections.payments.captured_at",
      "order.payment_collections.payments.canceled_at",
    ],
    filters: { id: data.id },
  })) as {
    data: {
      id: string;
      order?: {
        id: string;
        payment_collections?: ({ payments?: (PaymentRow | null)[] | null } | null)[] | null;
      } | null;
    }[];
  };
  const order = fulfillments[0]?.order;
  if (!order) return;
  const payments = uncapturedStripePayments(
    (order.payment_collections ?? []).flatMap((collection) => collection?.payments ?? []),
  );
  let retryError: unknown;
  for (const payment of payments) {
    try {
      await capturePaymentWorkflow(container).run({ input: { payment_id: payment.id } });
      logger.info(`Captured payment ${payment.id} of order ${order.id} on its shipment.`);
    } catch (error) {
      const transient = isTransientCaptureError(error);
      logger.error(
        `Capturing payment ${payment.id} of order ${order.id} on its shipment failed (${
          transient ? "transient; retrying" : "permanent"
        }): ${error instanceof Error ? error.message : String(error)}.${
          transient ? "" : " Capture it in Medusa Admin."
        }`,
      );
      if (transient && retryError === undefined) {
        retryError = error;
      }
    }
  }
  if (retryError !== undefined) {
    throw retryError;
  }
}

export const config: SubscriberConfig = {
  event: "shipment.created",
  context: { subscriberId: "capture-on-shipment" },
};
