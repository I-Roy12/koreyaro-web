import assert from "node:assert/strict";
import test from "node:test";
import { getLegalReadiness } from "../lib/legal/readiness";

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = ["NODE_ENV", "NEXT_PUBLIC_TERMS_URL", "NEXT_PUBLIC_PRIVACY_URL", "SUPPORT_EMAIL"] as const;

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

test("legal readiness uses built-in paths by default", () => {
  runWithEnv({}, () => {
    const readiness = getLegalReadiness("development");
    assert.equal(readiness.termsUrl, "/legal/terms");
    assert.equal(readiness.privacyUrl, "/legal/privacy");
    assert.equal(readiness.termsUrlValid, true);
    assert.equal(readiness.privacyUrlValid, true);
  });
});

test("legal readiness requires https for absolute urls in production", () => {
  runWithEnv(
    {
      NEXT_PUBLIC_TERMS_URL: "http://example.com/terms",
      NEXT_PUBLIC_PRIVACY_URL: "https://example.com/privacy"
    },
    () => {
      const readiness = getLegalReadiness("production");
      assert.equal(readiness.termsUrlValid, false);
      assert.equal(readiness.termsUrlIssue, "HTTPS_REQUIRED_IN_PRODUCTION");
      assert.equal(readiness.privacyUrlValid, true);
    }
  );
});

test("legal readiness validates support email format", () => {
  runWithEnv({ SUPPORT_EMAIL: "invalid-email" }, () => {
    const readiness = getLegalReadiness("production");
    assert.equal(readiness.supportEmailValid, false);
  });

  runWithEnv({ SUPPORT_EMAIL: "support@koreyaro.app" }, () => {
    const readiness = getLegalReadiness("production");
    assert.equal(readiness.supportEmailValid, true);
  });
});
