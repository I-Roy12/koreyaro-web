import assert from "node:assert/strict";
import test from "node:test";
import { getPaymentReadiness } from "../lib/payments/readiness";

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = [
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "APP_BASE_URL",
  "STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES",
  "NODE_ENV"
] as const;

function runWithEnv(overrides: Partial<EnvSnapshot>, run: () => void) {
  const env = process.env as Record<string, string | undefined>;
  const before: EnvSnapshot = {};
  for (const key of ENV_KEYS) {
    before[key] = env[key];
  }

  try {
    for (const key of ENV_KEYS) {
      const value = overrides[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
    run();
  } finally {
    for (const key of ENV_KEYS) {
      const value = before[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
  }
}

test("payment readiness reports all missing keys when env is empty", () => {
  runWithEnv({}, () => {
    const readiness = getPaymentReadiness();

    assert.equal(readiness.ready, false);
    assert.deepEqual(readiness.missing.sort(), [
      "NEXT_PUBLIC_APP_URL",
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET"
    ]);
    assert.equal(readiness.appUrlSource, null);
    assert.equal(readiness.appUrlIssue, "MISSING");
    assert.equal(readiness.appUrlValue, null);
    assert.deepEqual(readiness.paymentMethodTypes, ["card"]);
  });
});

test("payment readiness is ready when stripe keys and APP_BASE_URL are set", () => {
  runWithEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      APP_BASE_URL: "http://localhost:3000",
      NODE_ENV: "development"
    },
    () => {
      const readiness = getPaymentReadiness();

      assert.equal(readiness.ready, true);
      assert.deepEqual(readiness.missing, []);
      assert.equal(readiness.appUrlSource, "APP_BASE_URL");
      assert.equal(readiness.mode, "development");
      assert.equal(readiness.appUrlIssue, null);
      assert.equal(readiness.appUrlValue, "http://localhost:3000");
      assert.deepEqual(readiness.paymentMethodTypes, ["card"]);
    }
  );
});

test("payment readiness prefers NEXT_PUBLIC_APP_URL when both URLs exist", () => {
  runWithEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      NEXT_PUBLIC_APP_URL: "https://example.com",
      APP_BASE_URL: "https://fallback.example.com",
      NODE_ENV: "production"
    },
    () => {
      const readiness = getPaymentReadiness();

      assert.equal(readiness.ready, true);
      assert.equal(readiness.appUrlSource, "NEXT_PUBLIC_APP_URL");
      assert.equal(readiness.mode, "production");
      assert.equal(readiness.appUrlIssue, null);
      assert.equal(readiness.appUrlValue, "https://example.com");
      assert.deepEqual(readiness.paymentMethodTypes, ["card"]);
    }
  );
});

test("payment readiness includes paypay when stripe checkout payment method env includes it", () => {
  runWithEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      APP_BASE_URL: "http://localhost:3000",
      STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES: "paypay,card",
      NODE_ENV: "development"
    },
    () => {
      const readiness = getPaymentReadiness();
      assert.deepEqual(readiness.paymentMethodTypes, ["card", "paypay"]);
    }
  );
});

test("payment readiness marks wildcard app url as invalid", () => {
  runWithEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      NEXT_PUBLIC_APP_URL: "http://0.0.0.0:3000",
      NODE_ENV: "development"
    },
    () => {
      const readiness = getPaymentReadiness();

      assert.equal(readiness.ready, false);
      assert.equal(readiness.appUrlIssue, "WILDCARD_HOST");
      assert.equal(readiness.appUrlSource, "NEXT_PUBLIC_APP_URL");
      assert.equal(readiness.appUrlValue, "http://0.0.0.0:3000");
    }
  );
});

test("payment readiness marks localhost app url invalid in production", () => {
  runWithEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      NEXT_PUBLIC_APP_URL: "https://localhost:3000",
      NODE_ENV: "production"
    },
    () => {
      const readiness = getPaymentReadiness();

      assert.equal(readiness.ready, false);
      assert.equal(readiness.appUrlIssue, "LOCALHOST_IN_PRODUCTION");
      assert.equal(readiness.appUrlSource, "NEXT_PUBLIC_APP_URL");
      assert.equal(readiness.appUrlValue, "https://localhost:3000");
    }
  );
});
