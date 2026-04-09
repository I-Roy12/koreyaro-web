import assert from "node:assert/strict";
import test from "node:test";
import { resolveStripeCheckoutPaymentMethodTypes } from "../lib/payments/stripe";

test("resolveStripeCheckoutPaymentMethodTypes uses card by default", () => {
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes(undefined), ["card"]);
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes(""), ["card"]);
});

test("resolveStripeCheckoutPaymentMethodTypes keeps card first and accepts paypay", () => {
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes("paypay"), ["card", "paypay"]);
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes("paypay,card"), ["card", "paypay"]);
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes("card,paypay"), ["card", "paypay"]);
});

test("resolveStripeCheckoutPaymentMethodTypes drops unknown/duplicate values", () => {
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes("paypay,unknown,paypay"), ["card", "paypay"]);
  assert.deepEqual(resolveStripeCheckoutPaymentMethodTypes("unknown,bank_transfer"), ["card"]);
});
