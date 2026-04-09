import assert from "node:assert/strict";
import test from "node:test";
import { getLaunchReadiness } from "../lib/launch/readiness";

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = [
  "NODE_ENV",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "APP_BASE_URL",
  "SESSION_SECRET",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPPORT_EMAIL",
  "NEXT_PUBLIC_TERMS_URL",
  "NEXT_PUBLIC_PRIVACY_URL"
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

test("launch readiness is not ready when required configuration is missing", () => {
  runWithEnv({ NODE_ENV: "development" }, () => {
    const readiness = getLaunchReadiness();
    assert.equal(readiness.ready, false);
    assert.equal(readiness.requiredRemaining > 0, true);
    assert.equal(readiness.sections.length, 4);
  });
});

test("launch readiness is ready in production when all required configuration is set", () => {
  runWithEnv(
    {
      NODE_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_x",
      STRIPE_WEBHOOK_SECRET: "whsec_live_x",
      NEXT_PUBLIC_APP_URL: "https://koreyaro.app",
      SESSION_SECRET: "session-secret-production-value",
      SUPPORT_EMAIL: "support@koreyaro.app",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key"
    },
    () => {
      const readiness = getLaunchReadiness();
      assert.equal(readiness.ready, true);
      assert.equal(readiness.requiredRemaining, 0);
      const paymentSection = readiness.sections.find((section) => section.id === "payments");
      assert.equal(paymentSection?.ready, true);
    }
  );
});

test("launch readiness in production fails when app url is not https", () => {
  runWithEnv(
    {
      NODE_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_x",
      STRIPE_WEBHOOK_SECRET: "whsec_live_x",
      NEXT_PUBLIC_APP_URL: "http://koreyaro.app",
      SESSION_SECRET: "session-secret-production-value",
      SUPPORT_EMAIL: "support@koreyaro.app",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key"
    },
    () => {
      const readiness = getLaunchReadiness();
      assert.equal(readiness.ready, false);
      const httpsItem = readiness.sections
        .flatMap((section) => section.items)
        .find((item) => item.id === "payment-app-url-https");
      assert.equal(httpsItem?.ready, false);
    }
  );
});
