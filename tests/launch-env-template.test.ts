import assert from "node:assert/strict";
import test from "node:test";
import { buildLaunchEnvTemplate } from "../lib/launch/env-template";

function assertContainsRequiredKeys(template: string): void {
  const requiredKeys = [
    "SESSION_SECRET=",
    "NEXT_PUBLIC_SUPABASE_URL=",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY=",
    "SUPABASE_SERVICE_ROLE_KEY=",
    "NEXT_PUBLIC_APP_URL=",
    "STRIPE_SECRET_KEY=",
    "STRIPE_WEBHOOK_SECRET=",
    "SUPPORT_EMAIL="
  ];

  for (const key of requiredKeys) {
    assert.equal(template.includes(key), true, `missing key in template: ${key}`);
  }
}

test("buildLaunchEnvTemplate production preset includes all launch required keys", () => {
  const template = buildLaunchEnvTemplate("production");
  assertContainsRequiredKeys(template);
  assert.equal(template.includes("STRIPE_SECRET_KEY=sk_live_xxx"), true);
  assert.equal(template.includes("NEXT_PUBLIC_APP_URL=https://"), true);
});

test("buildLaunchEnvTemplate development preset includes all launch required keys", () => {
  const template = buildLaunchEnvTemplate("development");
  assertContainsRequiredKeys(template);
  assert.equal(template.includes("STRIPE_SECRET_KEY=sk_test_xxx"), true);
  assert.equal(template.includes("NEXT_PUBLIC_APP_URL=http://"), true);
});
