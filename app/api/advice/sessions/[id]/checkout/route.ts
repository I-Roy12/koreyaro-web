import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { markAdviceCheckoutCreated } from "@/lib/advice/mock-store";
import { requireUser } from "@/lib/auth/require-user";
import { requireAdviceSessionRequester } from "@/lib/advice/session-access";
import { resolvePaymentAppOrigin } from "@/lib/payments/app-url";
import { getPaymentReadiness } from "@/lib/payments/readiness";
import {
  createStripeCheckoutSession,
  resolveStripeCheckoutPaymentMethodTypes,
  StripeApiError
} from "@/lib/payments/stripe";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";
import { protectMutationRequest } from "@/lib/server/csrf";
import { getServerSupabaseClient, maybeGetServerSupabaseClient } from "@/lib/supabase/server";

type Params = { params: Promise<{ id: string }> };

type AdviceSessionRecord = {
  id: string;
  requester_id: string;
  title: string;
  price_yen: number;
};

type AdvicePaymentRecord = {
  id: string;
  payment_status: "pending" | "paid" | "failed" | "refunded";
  provider: string;
  provider_ref: string | null;
};

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

function toCheckoutStatus(status: AdvicePaymentRecord["payment_status"]): "created" | "paid" {
  return status === "paid" ? "paid" : "created";
}

function canUseMockCheckout(): boolean {
  return process.env.NODE_ENV !== "production";
}

function isSupabaseSchemaError(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("could not find the table") ||
    normalized.includes("does not exist") ||
    normalized.includes("schema cache")
  );
}

function createPaymentConfigErrorResponse() {
  const readiness = getPaymentReadiness();
  const reasons: string[] = [];
  if (readiness.missing.length > 0) {
    reasons.push(`未設定: ${readiness.missing.join(" / ")}`);
  }
  if (readiness.appUrlIssue) {
    reasons.push(`URL不正: ${readiness.appUrlIssue}`);
  }

  return errorResponse(
    503,
    "PAYMENT_NOT_CONFIGURED",
    `決済機能の設定が未完了です。STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET / NEXT_PUBLIC_APP_URL（または APP_BASE_URL）を確認してください。${
      reasons.length > 0 ? ` ${reasons.join(" / ")}` : ""
    }`
  );
}

async function createMockCheckoutResponse(sessionId: string) {
  const updated = await markAdviceCheckoutCreated(sessionId);
  if (!updated) {
    return errorResponse(404, "NOT_FOUND", "Advice session not found");
  }

  return NextResponse.json(
    {
      sessionId,
      checkoutStatus: "created",
      provider: "mock",
      message: "Mock checkout created",
      checkoutUrl: `/advice/${sessionId}?payment=success`,
      paymentMethodTypes: resolveStripeCheckoutPaymentMethodTypes(),
      mockCheckout: true
    },
    { status: 201 }
  );
}

async function findOrCreatePayment(
  session: AdviceSessionRecord
): Promise<AdvicePaymentRecord> {
  const supabase = getServerSupabaseClient();
  const { data: existingPayment, error: paymentReadError } = await supabase
    .from("advice_payments")
    .select("id,payment_status,provider,provider_ref")
    .eq("session_id", session.id)
    .maybeSingle<AdvicePaymentRecord>();

  if (paymentReadError) {
    throw new Error(`advice_payments read failed: ${paymentReadError.message}`);
  }

  if (existingPayment) {
    return existingPayment;
  }

  const amount = session.price_yen;
  const fee = Math.floor(amount * 0.2);

  const { data: createdPayment, error: paymentCreateError } = await supabase
    .from("advice_payments")
    .insert({
      id: randomUUID(),
      session_id: session.id,
      amount_yen: amount,
      fee_yen: fee,
      payout_yen: amount - fee,
      payment_status: "pending",
      provider: "stripe"
    })
    .select("id,payment_status,provider,provider_ref")
    .single<AdvicePaymentRecord>();

  if (paymentCreateError) {
    throw new Error(`advice_payments insert failed: ${paymentCreateError.message}`);
  }

  return createdPayment;
}

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const rateLimit = checkRequestRateLimit({
    namespace: "advice:checkout:create",
    request,
    identityKey: `${auth.user.id}:${id}`,
    maxRequests: 6,
    windowMs: 60_000
  });
  if (!rateLimit.ok) {
    return createRateLimitExceededResponse({
      result: rateLimit,
      message: "支払い準備の操作が多すぎます。少し待ってから再試行してください。"
    });
  }

  const maybeSupabase = maybeGetServerSupabaseClient();
  if (!maybeSupabase) {
    const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: auth.user.id });
    if ("response" in access) return access.response;

    if (!canUseMockCheckout()) {
      return createPaymentConfigErrorResponse();
    }

    return createMockCheckoutResponse(access.session.id);
  }

  const supabase = getServerSupabaseClient();

  const { data: session, error: sessionError } = await supabase
    .from("advice_sessions")
    .select("id,requester_id,title,price_yen")
    .eq("id", id)
    .maybeSingle<AdviceSessionRecord>();

  if (sessionError) {
    if (canUseMockCheckout() && isSupabaseSchemaError(sessionError.message)) {
      const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: auth.user.id });
      if ("response" in access) return access.response;
      return createMockCheckoutResponse(access.session.id);
    }
    return errorResponse(500, "DB_ERROR", `advice_sessions read failed: ${sessionError.message}`);
  }

  if (!session) {
    return errorResponse(404, "NOT_FOUND", "Advice session not found");
  }

  if (session.requester_id !== auth.user.id) {
    return errorResponse(403, "FORBIDDEN", "Only the requester can start checkout");
  }

  let payment: AdvicePaymentRecord;
  try {
    payment = await findOrCreatePayment(session);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to prepare payment";
    if (canUseMockCheckout() && isSupabaseSchemaError(message)) {
      return createMockCheckoutResponse(session.id);
    }
    return errorResponse(500, "DB_ERROR", message);
  }

  if (payment.payment_status === "paid") {
    const paymentMethodTypes = resolveStripeCheckoutPaymentMethodTypes();
    return NextResponse.json(
      {
        sessionId: session.id,
        checkoutStatus: "paid",
        provider: payment.provider,
        message: "Payment already completed",
        paymentMethodTypes
      },
      { status: 200 }
    );
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    if (!canUseMockCheckout()) {
      return createPaymentConfigErrorResponse();
    }

    return createMockCheckoutResponse(session.id);
  }

  try {
    const readiness = getPaymentReadiness();
    if (!canUseMockCheckout() && !readiness.ready) {
      return createPaymentConfigErrorResponse();
    }

    const origin = resolvePaymentAppOrigin(request);
    const successUrl = `${origin}/advice/${session.id}?payment=success`;
    const cancelUrl = `${origin}/advice/${session.id}?payment=cancel`;

    const checkoutSession = await createStripeCheckoutSession({
      amountYen: session.price_yen,
      title: session.title,
      adviceSessionId: session.id,
      advicePaymentId: payment.id,
      successUrl,
      cancelUrl,
      customerEmail: auth.user.email
    });

    const { error: paymentUpdateError } = await supabase
      .from("advice_payments")
      .update({
        provider: "stripe",
        provider_ref: checkoutSession.id
      })
      .eq("id", payment.id);

    if (paymentUpdateError) {
      if (canUseMockCheckout() && isSupabaseSchemaError(paymentUpdateError.message)) {
        return createMockCheckoutResponse(session.id);
      }
      return errorResponse(500, "DB_ERROR", `advice_payments update failed: ${paymentUpdateError.message}`);
    }

    return NextResponse.json(
      {
        sessionId: session.id,
        checkoutStatus: toCheckoutStatus(payment.payment_status),
        provider: "stripe",
        message: "Stripe checkout created",
        checkoutUrl: checkoutSession.url,
        paymentMethodTypes: checkoutSession.paymentMethodTypes
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof StripeApiError) {
      return errorResponse(502, "STRIPE_ERROR", error.message);
    }

    const message = error instanceof Error ? error.message : "Failed to create checkout";
    if (canUseMockCheckout() && isSupabaseSchemaError(message)) {
      return createMockCheckoutResponse(session.id);
    }
    return errorResponse(500, "CHECKOUT_ERROR", message);
  }
}
