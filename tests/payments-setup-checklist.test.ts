import assert from "node:assert/strict";
import test from "node:test";
import { buildPaymentSetupChecklist } from "../lib/payments/setup-checklist";

test("checklist marks missing required items in development", () => {
  const checklist = buildPaymentSetupChecklist(
    {
      mode: "development",
      redacted: false,
      missing: ["STRIPE_SECRET_KEY", "NEXT_PUBLIC_APP_URL"],
      appUrlIssue: "MISSING",
      appUrlValue: null
    },
    "http://localhost:3000"
  );

  assert.equal(checklist.totalRequired, 4);
  assert.equal(checklist.remainingRequired, 3);
  const stripeSecret = checklist.items.find((item) => item.id === "stripe-secret");
  assert.equal(stripeSecret?.ready, false);
  const webhookSecret = checklist.items.find((item) => item.id === "stripe-webhook-secret");
  assert.equal(webhookSecret?.ready, true);
  const appUrlValid = checklist.items.find((item) => item.id === "app-url-valid");
  assert.equal(appUrlValid?.ready, false);
});

test("checklist includes https requirement in production", () => {
  const checklist = buildPaymentSetupChecklist(
    {
      mode: "production",
      redacted: false,
      missing: [],
      appUrlIssue: null,
      appUrlValue: "http://example.com"
    },
    "https://example.com"
  );

  assert.equal(checklist.totalRequired, 5);
  const httpsItem = checklist.items.find((item) => item.id === "app-url-https-production");
  assert.equal(httpsItem?.ready, false);
  assert.equal(checklist.remainingRequired, 1);
});

test("checklist shows single required auth item when response is redacted", () => {
  const checklist = buildPaymentSetupChecklist(
    {
      mode: "production",
      redacted: true
    },
    "https://example.com"
  );

  assert.equal(checklist.totalRequired, 1);
  assert.equal(checklist.completedRequired, 0);
  assert.equal(checklist.items[0]?.id, "auth-required");
});

test("mobile reachable item is optional and passes for LAN/https host", () => {
  const checklist = buildPaymentSetupChecklist(
    {
      mode: "development",
      redacted: false,
      missing: [],
      appUrlIssue: null,
      appUrlValue: "https://example.com"
    },
    "http://192.168.0.21:3000"
  );

  const mobileItem = checklist.items.find((item) => item.id === "mobile-origin-reachable");
  assert.equal(mobileItem?.required, false);
  assert.equal(mobileItem?.ready, true);
  assert.equal(checklist.remainingRequired, 0);
});
