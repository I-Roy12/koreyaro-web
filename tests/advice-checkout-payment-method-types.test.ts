import assert from "node:assert/strict";
import test from "node:test";
import type { PublicUser } from "../lib/auth/store";

Reflect.set(process.env, "NODE_ENV", "test");

const adviceSessionsRoute = (await import(new URL("../app/api/advice/sessions/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const adviceCheckoutRoute = (await import(new URL("../app/api/advice/sessions/[id]/checkout/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

type GlobalWithTestState = typeof globalThis & {
  __koreyaroTestAuthUser?: PublicUser | null;
  __koreyaroAdviceStore?: unknown;
  __koreyaroAdviceSeedPromise?: unknown;
};

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = ["STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES", "NODE_ENV"] as const;

const globalWithTestState = globalThis as GlobalWithTestState;

const ownerUser: PublicUser = {
  id: "00000000-0000-4000-8000-00000000b001",
  name: "Advice Checkout Owner",
  email: "advice-checkout-owner@koreyaro.test",
  createdAt: "2026-03-03T00:00:00.000Z"
};

function setAuthUser(user: PublicUser | null): void {
  globalWithTestState.__koreyaroTestAuthUser = user;
}

function resetAdviceState(): void {
  delete globalWithTestState.__koreyaroAdviceStore;
  delete globalWithTestState.__koreyaroAdviceSeedPromise;
}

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

async function createAdviceSessionId(): Promise<string> {
  const response = await adviceSessionsRoute.POST(
    new Request("http://localhost/api/advice/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "ai",
        title: "Checkout method types test",
        promptContext: "testing payment method types",
        priceYen: 500
      })
    })
  );

  assert.equal(response.status, 201);
  const json = (await response.json()) as { id?: string };
  assert.ok(json.id);
  return json.id;
}

test.beforeEach(() => {
  resetAdviceState();
  setAuthUser(ownerUser);
});

test.after(() => {
  delete globalWithTestState.__koreyaroTestAuthUser;
});

test("checkout response includes paypay when STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES enables it", async () => {
  await runWithEnv(
    {
      NODE_ENV: "test",
      STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES: "paypay,card"
    },
    async () => {
      const sessionId = await createAdviceSessionId();
      const checkoutResponse = await adviceCheckoutRoute.POST(
        new Request(`http://localhost/api/advice/sessions/${sessionId}/checkout`, { method: "POST" }),
        { params: Promise.resolve({ id: sessionId }) }
      );

      assert.equal(checkoutResponse.status, 201);
      const checkoutJson = (await checkoutResponse.json()) as { paymentMethodTypes?: string[] };
      assert.deepEqual(checkoutJson.paymentMethodTypes, ["card", "paypay"]);
    }
  );
});

test("checkout response falls back to card when STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES is unknown", async () => {
  await runWithEnv(
    {
      NODE_ENV: "test",
      STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES: "bank_transfer"
    },
    async () => {
      const sessionId = await createAdviceSessionId();
      const checkoutResponse = await adviceCheckoutRoute.POST(
        new Request(`http://localhost/api/advice/sessions/${sessionId}/checkout`, { method: "POST" }),
        { params: Promise.resolve({ id: sessionId }) }
      );

      assert.equal(checkoutResponse.status, 201);
      const checkoutJson = (await checkoutResponse.json()) as { paymentMethodTypes?: string[] };
      assert.deepEqual(checkoutJson.paymentMethodTypes, ["card"]);
    }
  );
});
