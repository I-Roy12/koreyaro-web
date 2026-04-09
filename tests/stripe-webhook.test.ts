import assert from "node:assert/strict";
import test from "node:test";

import { StripeSignatureError } from "../lib/payments/stripe";

const webhookRoute = (await import(
  new URL("../app/api/stripe/webhook/route.ts", import.meta.url).href
)) as typeof import("../app/api/stripe/webhook/route");

type HandleWebhook = typeof webhookRoute.handleStripeWebhookRequest;
type WebhookDeps = NonNullable<Parameters<HandleWebhook>[1]>;

type CapturedLog = {
  message: string;
  context: Record<string, unknown>;
};

function makeDeps(overrides?: Partial<WebhookDeps>): { deps: WebhookDeps; logs: CapturedLog[] } {
  const logs: CapturedLog[] = [];

  const deps: WebhookDeps = {
    verifyEvent() {
      return {
        id: "evt_default",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_default",
            payment_status: "paid",
            metadata: {
              advice_session_id: "session_default"
            }
          }
        }
      };
    },
    async fetchPaymentBySession() {
      return {
        payment: {
          id: "payment_default",
          payment_status: "pending",
          provider_ref: null
        },
        error: null
      };
    },
    async markPaymentPaid() {
      return {
        updated: true,
        error: null
      };
    },
    async activateSession() {
      return { error: null };
    },
    logError(message: string, context: Record<string, unknown>) {
      logs.push({ message, context });
    }
  };

  return {
    deps: { ...deps, ...overrides },
    logs
  };
}

function makeRequest(payload: unknown): Request {
  return new Request("http://localhost/api/stripe/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": "t=1,v1=dummy"
    },
    body: JSON.stringify(payload)
  });
}

test("webhook success marks payment paid and activates session", async () => {
  let marked = 0;
  let activated = 0;

  const { deps, logs } = makeDeps({
    verifyEvent() {
      return {
        id: "evt_success",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_success",
            payment_status: "paid",
            metadata: {
              advice_session_id: "session_success"
            }
          }
        }
      };
    },
    async fetchPaymentBySession(adviceSessionId: string) {
      assert.equal(adviceSessionId, "session_success");
      return {
        payment: {
          id: "payment_success",
          payment_status: "pending",
          provider_ref: null
        },
        error: null
      };
    },
    async markPaymentPaid(input: { paymentId: string; checkoutSessionId: string | null }) {
      marked += 1;
      assert.equal(input.paymentId, "payment_success");
      assert.equal(input.checkoutSessionId, "cs_success");
      return {
        updated: true,
        error: null
      };
    },
    async activateSession(adviceSessionId: string) {
      activated += 1;
      assert.equal(adviceSessionId, "session_success");
      return { error: null };
    }
  });

  const response = await webhookRoute.handleStripeWebhookRequest(
    makeRequest({
      id: "evt_success",
      type: "checkout.session.completed",
      data: { object: { id: "cs_success", metadata: { advice_session_id: "session_success" } } }
    }),
    deps
  );

  const json = (await response.json()) as {
    received: boolean;
    sessionId: string;
    paymentStatus: string;
    idempotent: boolean;
  };

  assert.equal(response.status, 200);
  assert.equal(json.received, true);
  assert.equal(json.sessionId, "session_success");
  assert.equal(json.paymentStatus, "paid");
  assert.equal(json.idempotent, false);
  assert.equal(marked, 1);
  assert.equal(activated, 1);
  assert.equal(logs.length, 0);
});

test("webhook duplicate notification stays idempotent and still activates session", async () => {
  let marked = 0;
  let activated = 0;

  const { deps, logs } = makeDeps({
    verifyEvent() {
      return {
        id: "evt_duplicate",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_duplicate",
            payment_status: "paid",
            metadata: {
              advice_session_id: "session_duplicate"
            }
          }
        }
      };
    },
    async fetchPaymentBySession() {
      return {
        payment: {
          id: "payment_duplicate",
          payment_status: "paid",
          provider_ref: "cs_duplicate"
        },
        error: null
      };
    },
    async markPaymentPaid() {
      marked += 1;
      return {
        updated: true,
        error: null
      };
    },
    async activateSession(adviceSessionId: string) {
      activated += 1;
      assert.equal(adviceSessionId, "session_duplicate");
      return { error: null };
    }
  });

  const response = await webhookRoute.handleStripeWebhookRequest(
    makeRequest({
      id: "evt_duplicate",
      type: "checkout.session.completed",
      data: { object: { id: "cs_duplicate", metadata: { advice_session_id: "session_duplicate" } } }
    }),
    deps
  );

  const json = (await response.json()) as {
    idempotent: boolean;
    sessionId: string;
  };

  assert.equal(response.status, 200);
  assert.equal(json.sessionId, "session_duplicate");
  assert.equal(json.idempotent, true);
  assert.equal(marked, 0);
  assert.equal(activated, 1);
  assert.equal(logs.length, 0);
});

test("webhook invalid signature returns unified error and logs event/session context", async () => {
  const { deps, logs } = makeDeps({
    verifyEvent() {
      throw new StripeSignatureError("Webhook signature verification failed.");
    },
    async fetchPaymentBySession() {
      throw new Error("fetchPaymentBySession should not be called for invalid signature");
    },
    async markPaymentPaid() {
      throw new Error("markPaymentPaid should not be called for invalid signature");
    },
    async activateSession() {
      throw new Error("activateSession should not be called for invalid signature");
    }
  });

  const response = await webhookRoute.handleStripeWebhookRequest(
    makeRequest({
      id: "evt_invalid",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_invalid",
          metadata: {
            advice_session_id: "session_invalid"
          }
        }
      }
    }),
    deps
  );

  const json = (await response.json()) as {
    error?: {
      code?: string;
      message?: string;
      errorId?: string;
      details?: {
        eventId?: string;
        sessionId?: string;
      };
    };
  };

  assert.equal(response.status, 400);
  assert.equal(json.error?.code, "INVALID_SIGNATURE");
  assert.equal(json.error?.message, "Webhook signature verification failed.");
  assert.equal(typeof json.error?.errorId, "string");
  assert.equal(json.error?.details?.eventId, "evt_invalid");
  assert.equal(json.error?.details?.sessionId, "session_invalid");

  assert.equal(logs.length, 1);
  assert.equal(logs[0]?.context.eventId, "evt_invalid");
  assert.equal(logs[0]?.context.adviceSessionId, "session_invalid");
});
