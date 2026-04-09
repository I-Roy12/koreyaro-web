import { getPaymentAppUrlReadiness, type PaymentAppUrlIssue, type PaymentAppUrlSource } from "@/lib/payments/app-url";
import { resolveStripeCheckoutPaymentMethodTypes, type StripeCheckoutPaymentMethodType } from "@/lib/payments/stripe";

export const PAYMENT_ENV_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "NEXT_PUBLIC_APP_URL"] as const;

export type PaymentEnvKey = (typeof PAYMENT_ENV_KEYS)[number];

export type PaymentReadiness = {
  provider: "stripe";
  ready: boolean;
  missing: PaymentEnvKey[];
  mode: string;
  appUrlSource: PaymentAppUrlSource;
  appUrlValue: string | null;
  appUrlIssue: PaymentAppUrlIssue | null;
  paymentMethodTypes: StripeCheckoutPaymentMethodType[];
};

export function getPaymentReadiness(): PaymentReadiness {
  const missing: PaymentEnvKey[] = [];
  const mode = process.env.NODE_ENV ?? "development";

  if (!process.env.STRIPE_SECRET_KEY) {
    missing.push("STRIPE_SECRET_KEY");
  }

  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    missing.push("STRIPE_WEBHOOK_SECRET");
  }

  const appUrlReadiness = getPaymentAppUrlReadiness(mode);
  if (appUrlReadiness.issue === "MISSING") {
    missing.push("NEXT_PUBLIC_APP_URL");
  }

  return {
    provider: "stripe",
    ready: missing.length === 0 && appUrlReadiness.issue === null,
    missing,
    mode,
    appUrlSource: appUrlReadiness.source,
    appUrlValue: appUrlReadiness.value,
    appUrlIssue: appUrlReadiness.issue,
    paymentMethodTypes: resolveStripeCheckoutPaymentMethodTypes()
  };
}
