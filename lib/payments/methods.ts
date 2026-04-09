export type PaymentMethodSupportStatus = "available" | "setup_required" | "unavailable";

export type PaymentMethodSupport = {
  id: "credit_card" | "apple_pay" | "paypay";
  label: string;
  status: PaymentMethodSupportStatus;
  description: string;
};

type PaymentReadinessLike = {
  provider?: string;
  ready?: boolean;
  appUrlValue?: string | null;
  paymentMethodTypes?: string[];
};

function isHttpsUrl(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith("https://");
}

export function getPaymentMethodSupport(readiness: PaymentReadinessLike | null): PaymentMethodSupport[] {
  const provider = (readiness?.provider ?? "stripe").toLowerCase();
  const stripeEnabled = provider === "stripe" && readiness?.ready === true;
  const httpsReady = isHttpsUrl(readiness?.appUrlValue);
  const checkoutPaymentMethodTypes = Array.isArray(readiness?.paymentMethodTypes)
    ? readiness.paymentMethodTypes
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim().toLowerCase())
    : [];
  const paypayEnabled = checkoutPaymentMethodTypes.includes("paypay");

  return [
    {
      id: "credit_card",
      label: "クレジットカード",
      status: stripeEnabled ? "available" : "setup_required",
      description: stripeEnabled
        ? "現在の設定で利用できます。"
        : "Stripe設定が完了すると利用できます。"
    },
    {
      id: "apple_pay",
      label: "Apple Pay",
      status: stripeEnabled && httpsReady ? "setup_required" : "unavailable",
      description:
        stripeEnabled && httpsReady
          ? "Stripeダッシュボードでドメイン検証を行うと有効化できます。"
          : "Stripe設定完了 + https公開URLの設定後に有効化できます。"
    },
    {
      id: "paypay",
      label: "PayPay",
      status: stripeEnabled ? (paypayEnabled ? "available" : "setup_required") : "unavailable",
      description: stripeEnabled
        ? paypayEnabled
          ? "現在の設定で利用できます。"
          : "STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES に paypay を追加すると利用できます。"
        : "Stripe設定完了後に有効化できます。"
    }
  ];
}
