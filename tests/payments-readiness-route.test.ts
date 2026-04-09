import assert from "node:assert/strict";
import test from "node:test";

const readinessRoute = (await import(new URL("../app/api/payments/readiness/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
};

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = [
  "NODE_ENV",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "APP_BASE_URL",
  "STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES"
] as const;

function runWithEnv(overrides: Partial<EnvSnapshot>, run: () => Promise<void> | void): Promise<void> | void {
  const env = process.env as Record<string, string | undefined>;
  const before: EnvSnapshot = {};
  for (const key of ENV_KEYS) {
    before[key] = env[key];
  }

  const restore = () => {
    for (const key of ENV_KEYS) {
      const value = before[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
  };

  try {
    for (const key of ENV_KEYS) {
      const value = overrides[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
    const result = run();
    if (result && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).finally(restore);
    }
    restore();
  } catch (error) {
    restore();
    throw error;
  }
}

function assertNoStore(response: Response): void {
  const cacheControl = response.headers.get("cache-control") ?? "";
  assert.match(cacheControl, /no-store/i);
}

test("payments readiness route redacts details in production for unauthenticated request", async () => {
  await runWithEnv(
    {
      NODE_ENV: "production",
      STRIPE_SECRET_KEY: undefined,
      STRIPE_WEBHOOK_SECRET: undefined,
      NEXT_PUBLIC_APP_URL: undefined,
      APP_BASE_URL: undefined
    },
    async () => {
      const response = await readinessRoute.GET(new Request("http://localhost/api/payments/readiness"));
      assert.equal(response.status, 200);
      assertNoStore(response);

      const json = (await response.json()) as {
        payment: Record<string, unknown>;
      };

      assert.equal(json.payment.ready, false);
      assert.equal(json.payment.mode, "production");
      assert.equal(json.payment.redacted, true);
      assert.deepEqual(json.payment.paymentMethodTypes, ["card"]);
      assert.equal("missing" in json.payment, false);
      assert.equal("appUrlIssue" in json.payment, false);
      assert.equal("appUrlValue" in json.payment, false);
      assert.equal("appUrlSource" in json.payment, false);
    }
  );
});

test("payments readiness route returns detailed diagnostics outside production", async () => {
  await runWithEnv(
    {
      NODE_ENV: "development",
      STRIPE_SECRET_KEY: undefined,
      STRIPE_WEBHOOK_SECRET: undefined,
      NEXT_PUBLIC_APP_URL: undefined,
      APP_BASE_URL: undefined,
      STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES: "paypay"
    },
    async () => {
      const response = await readinessRoute.GET(new Request("http://localhost/api/payments/readiness"));
      assert.equal(response.status, 200);
      assertNoStore(response);

      const json = (await response.json()) as {
        payment: {
          redacted?: boolean;
          missing?: string[];
          appUrlIssue?: string | null;
          paymentMethodTypes?: string[];
        };
      };

      assert.equal(json.payment.redacted, false);
      assert.deepEqual((json.payment.missing ?? []).sort(), [
        "NEXT_PUBLIC_APP_URL",
        "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET"
      ]);
      assert.equal(json.payment.appUrlIssue, "MISSING");
      assert.deepEqual(json.payment.paymentMethodTypes, ["card", "paypay"]);
    }
  );
});
