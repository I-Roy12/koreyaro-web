import { NextResponse } from "next/server";
import { StripeSignatureError, verifyStripeWebhookEvent } from "@/lib/payments/stripe";
import { apiErrorResponse } from "@/lib/server/api-error";
import { getServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const ROUTE = "/api/stripe/webhook";

type AdvicePaymentRecord = {
  id: string;
  payment_status: "pending" | "paid" | "failed" | "refunded";
  provider_ref: string | null;
};

type WebhookEvent = ReturnType<typeof verifyStripeWebhookEvent>;

type WebhookContext = {
  eventId?: string;
  eventType?: string;
  adviceSessionId?: string;
  checkoutSessionId?: string;
};

type WebhookDeps = {
  verifyEvent: typeof verifyStripeWebhookEvent;
  fetchPaymentBySession: (
    adviceSessionId: string
  ) => Promise<{ payment: AdvicePaymentRecord | null; error: unknown | null }>;
  markPaymentPaid: (input: {
    paymentId: string;
    checkoutSessionId: string | null;
  }) => Promise<{ updated: boolean; error: unknown | null }>;
  activateSession: (adviceSessionId: string) => Promise<{ error: unknown | null }>;
  logError: (message: string, context: Record<string, unknown>) => void;
};

function defaultWebhookDeps(): WebhookDeps {
  return {
    verifyEvent: verifyStripeWebhookEvent,
    async fetchPaymentBySession(adviceSessionId: string) {
      const supabase = getServerSupabaseClient();
      const { data, error } = await supabase
        .from("advice_payments")
        .select("id,payment_status,provider_ref")
        .eq("session_id", adviceSessionId)
        .maybeSingle<AdvicePaymentRecord>();
      return {
        payment: data ?? null,
        error
      };
    },
    async markPaymentPaid(input: { paymentId: string; checkoutSessionId: string | null }) {
      const supabase = getServerSupabaseClient();
      const { data, error } = await supabase
        .from("advice_payments")
        .update({
          payment_status: "paid",
          provider_ref: input.checkoutSessionId
        })
        .eq("id", input.paymentId)
        .neq("payment_status", "paid")
        .select("id")
        .maybeSingle<{ id: string }>();

      return {
        updated: data !== null,
        error
      };
    },
    async activateSession(adviceSessionId: string) {
      const supabase = getServerSupabaseClient();
      const { error } = await supabase
        .from("advice_sessions")
        .update({
          status: "active"
        })
        .eq("id", adviceSessionId)
        .eq("status", "awaiting_payment");

      return { error };
    },
    logError(message: string, context: Record<string, unknown>) {
      // eslint-disable-next-line no-console
      console.error(message, context);
    }
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getString(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }
  return value;
}

function getCheckoutEventDetails(event: {
  type: string;
  data: { object: Record<string, unknown> };
}): {
  adviceSessionId: string | null;
  checkoutSessionId: string | null;
  paymentStatus: string | null;
} {
  const object = event.data.object;
  const metadata = isObject(object.metadata) ? object.metadata : null;

  return {
    adviceSessionId:
      getString(metadata?.advice_session_id) ?? getString(object.client_reference_id),
    checkoutSessionId: getString(object.id),
    paymentStatus: getString(object.payment_status)
  };
}

function extractContextFromRawPayload(rawBody: string): WebhookContext {
  try {
    const parsed = JSON.parse(rawBody) as unknown;
    if (!isObject(parsed)) return {};

    const eventId = getString(parsed.id) ?? undefined;
    const eventType = getString(parsed.type) ?? undefined;
    if (!isObject(parsed.data) || !isObject(parsed.data.object)) {
      return { eventId, eventType };
    }
    const details = getCheckoutEventDetails({
      type: eventType ?? "",
      data: { object: parsed.data.object }
    });

    return {
      eventId,
      eventType,
      adviceSessionId: details.adviceSessionId ?? undefined,
      checkoutSessionId: details.checkoutSessionId ?? undefined
    };
  } catch {
    return {};
  }
}

function isPaymentSuccessEvent(type: string): boolean {
  return type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded";
}

function buildErrorResponse(
  request: Request,
  deps: WebhookDeps,
  input: {
    status: number;
    code: string;
    message: string;
    context: WebhookContext;
    error?: unknown;
    stage: string;
  }
): NextResponse {
  deps.logError("[stripe-webhook] error", {
    route: ROUTE,
    stage: input.stage,
    eventId: input.context.eventId,
    eventType: input.context.eventType,
    adviceSessionId: input.context.adviceSessionId,
    checkoutSessionId: input.context.checkoutSessionId,
    error: input.error instanceof Error ? input.error.message : input.error ?? input.message
  });

  return apiErrorResponse({
    status: input.status,
    code: input.code,
    message: input.message,
    route: ROUTE,
    request,
    error: input.error ?? new Error(input.message),
    details: {
      eventId: input.context.eventId,
      eventType: input.context.eventType,
      sessionId: input.context.adviceSessionId,
      checkoutSessionId: input.context.checkoutSessionId
    }
  });
}

export async function handleStripeWebhookRequest(
  request: Request,
  deps: WebhookDeps = defaultWebhookDeps()
): Promise<Response> {
  const signatureHeader = request.headers.get("stripe-signature");
  const rawBody = await request.text();
  const rawContext = extractContextFromRawPayload(rawBody);

  if (!signatureHeader) {
    return buildErrorResponse(request, deps, {
      status: 400,
      code: "INVALID_SIGNATURE",
      message: "stripe-signature header is required",
      context: rawContext,
      stage: "signature_header"
    });
  }

  let event: WebhookEvent;
  try {
    event = deps.verifyEvent({
      payload: rawBody,
      signatureHeader
    });
  } catch (error) {
    if (error instanceof StripeSignatureError) {
      return buildErrorResponse(request, deps, {
        status: 400,
        code: "INVALID_SIGNATURE",
        message: error.message,
        context: rawContext,
        error,
        stage: "verify_signature"
      });
    }
    return buildErrorResponse(request, deps, {
      status: 500,
      code: "WEBHOOK_ERROR",
      message: "Webhook verification failed",
      context: rawContext,
      error,
      stage: "verify_unknown"
    });
  }

  if (!isPaymentSuccessEvent(event.type)) {
    return NextResponse.json(
      {
        received: true,
        ignored: true,
        eventType: event.type
      },
      { status: 200 }
    );
  }

  const details = getCheckoutEventDetails(event);
  const trustedContext: WebhookContext = {
    eventId: event.id,
    eventType: event.type,
    adviceSessionId: details.adviceSessionId ?? undefined,
    checkoutSessionId: details.checkoutSessionId ?? undefined
  };

  if (!details.adviceSessionId) {
    return buildErrorResponse(request, deps, {
      status: 400,
      code: "INVALID_EVENT",
      message: "advice_session_id metadata is missing",
      context: trustedContext,
      stage: "event_validation"
    });
  }

  if (event.type === "checkout.session.completed" && details.paymentStatus !== "paid") {
    return NextResponse.json(
      {
        received: true,
        ignored: true,
        reason: "payment_not_paid"
      },
      { status: 200 }
    );
  }

  const { payment, error: paymentReadError } = await deps.fetchPaymentBySession(details.adviceSessionId);
  if (paymentReadError) {
    return buildErrorResponse(request, deps, {
      status: 500,
      code: "DB_ERROR",
      message: "advice_payments read failed",
      context: trustedContext,
      error: paymentReadError,
      stage: "payment_read"
    });
  }

  if (!payment) {
    return buildErrorResponse(request, deps, {
      status: 404,
      code: "PAYMENT_NOT_FOUND",
      message: "Advice payment not found",
      context: trustedContext,
      stage: "payment_missing"
    });
  }

  let idempotent = payment.payment_status === "paid";
  if (!idempotent) {
    const { updated, error: paymentUpdateError } = await deps.markPaymentPaid({
      paymentId: payment.id,
      checkoutSessionId: details.checkoutSessionId ?? payment.provider_ref
    });

    if (paymentUpdateError) {
      return buildErrorResponse(request, deps, {
        status: 500,
        code: "DB_ERROR",
        message: "advice_payments update failed",
        context: trustedContext,
        error: paymentUpdateError,
        stage: "payment_update"
      });
    }

    idempotent = !updated;
  }

  const { error: sessionUpdateError } = await deps.activateSession(details.adviceSessionId);
  if (sessionUpdateError) {
    return buildErrorResponse(request, deps, {
      status: 500,
      code: "DB_ERROR",
      message: "advice_sessions update failed",
      context: trustedContext,
      error: sessionUpdateError,
      stage: "session_activate"
    });
  }

  return NextResponse.json(
    {
      received: true,
      sessionId: details.adviceSessionId,
      paymentStatus: "paid",
      idempotent
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  return handleStripeWebhookRequest(request);
}
