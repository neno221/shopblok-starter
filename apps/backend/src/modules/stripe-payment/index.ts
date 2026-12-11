import { ModuleProvider, Modules } from "@medusajs/framework/utils";

import { DualSecretStripeProviderService } from "./service";

// Payment Module provider (M9 T141, GAP-02): wraps `@medusajs/medusa/payment-stripe` under the
// same identifier (`stripe`, registered with id `stripe` as `pp_stripe_stripe` on
// `/hooks/payment/stripe_stripe`) so `STRIPE_WEBHOOK_SECRET_PREVIOUS` enables zero-downtime
// webhook signing secret rotation.
export default ModuleProvider(Modules.PAYMENT, {
  services: [DualSecretStripeProviderService],
});
