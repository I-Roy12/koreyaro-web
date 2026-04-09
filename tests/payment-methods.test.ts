import assert from "node:assert/strict";
import test from "node:test";
import { getPaymentMethodSupport } from "../lib/payments/methods";

test("payment methods show setup required when stripe is not ready", () => {
  const methods = getPaymentMethodSupport({
    provider: "stripe",
    ready: false,
    appUrlValue: "http://localhost:3000"
  });

  const card = methods.find((method) => method.id === "credit_card");
  const applePay = methods.find((method) => method.id === "apple_pay");
  const paypay = methods.find((method) => method.id === "paypay");

  assert.equal(card?.status, "setup_required");
  assert.equal(applePay?.status, "unavailable");
  assert.equal(paypay?.status, "unavailable");
});

test("payment methods show card available and apple pay setup-required when stripe is ready with https url", () => {
  const methods = getPaymentMethodSupport({
    provider: "stripe",
    ready: true,
    appUrlValue: "https://koreyaro.app"
  });

  const card = methods.find((method) => method.id === "credit_card");
  const applePay = methods.find((method) => method.id === "apple_pay");
  const paypay = methods.find((method) => method.id === "paypay");

  assert.equal(card?.status, "available");
  assert.equal(applePay?.status, "setup_required");
  assert.equal(paypay?.status, "setup_required");
});

test("payment methods show paypay available when checkout payment method types include paypay", () => {
  const methods = getPaymentMethodSupport({
    provider: "stripe",
    ready: true,
    appUrlValue: "https://koreyaro.app",
    paymentMethodTypes: ["card", "paypay"]
  });

  const paypay = methods.find((method) => method.id === "paypay");
  assert.equal(paypay?.status, "available");
});
