import { createHmac, timingSafeEqual } from "crypto";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const WEBHOOK_TOLERANCE_SECONDS = 300;

type JsonObject = Record<string, unknown>;
const DEFAULT_CHECKOUT_PAYMENT_METHOD_TYPES = ["card"] as const;
const SUPPORTED_CHECKOUT_PAYMENT_METHOD_TYPES = ["card", "paypay"] as const;

export type StripeCheckoutPaymentMethodType =
  (typeof SUPPORTED_CHECKOUT_PAYMENT_METHOD_TYPES)[number];

export type StripeCheckoutSession = {
  id: string;
  url: string;
  paymentMethodTypes: StripeCheckoutPaymentMethodType[];
};

export type CreateStripeCheckoutSessionInput = {
  amountYen: number;
  title: string;
  adviceSessionId: string;
  advicePaymentId: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
};

export type StripeEvent = {
  id: string;
  type: string;
  data: {
    object: JsonObject;
  };
};

export class StripeApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "StripeApiError";
    this.status = status;
    this.code = code;
  }
}

export class StripeSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StripeSignatureError";
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null;
}

function toProductName(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return "コレやろ！相談セッション";
  if (trimmed.length <= 80) return `コレやろ！相談: ${trimmed}`;
  return `コレやろ！相談: ${trimmed.slice(0, 77)}...`;
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function isSupportedPaymentMethodType(value: string): value is StripeCheckoutPaymentMethodType {
  return (SUPPORTED_CHECKOUT_PAYMENT_METHOD_TYPES as readonly string[]).includes(value);
}

export function resolveStripeCheckoutPaymentMethodTypes(
  envValue = process.env.STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES
): StripeCheckoutPaymentMethodType[] {
  if (!envValue) return [...DEFAULT_CHECKOUT_PAYMENT_METHOD_TYPES];

  const parsed = envValue
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter((value, index, array) => value.length > 0 && array.indexOf(value) === index)
    .filter(isSupportedPaymentMethodType);

  if (parsed.length === 0) return [...DEFAULT_CHECKOUT_PAYMENT_METHOD_TYPES];
  if (parsed.includes("card")) {
    return ["card", ...parsed.filter((type) => type !== "card")];
  }
  return ["card", ...parsed];
}

function toStripeApiError(payload: unknown, status: number): StripeApiError {
  if (!isObject(payload) || !isObject(payload.error)) {
    return new StripeApiError("Stripe API request failed", status);
  }

  const errorObject = payload.error;
  const message =
    typeof errorObject.message === "string" && errorObject.message.length > 0
      ? errorObject.message
      : "Stripe API request failed";
  const code = typeof errorObject.code === "string" ? errorObject.code : undefined;
  return new StripeApiError(message, status, code);
}

export async function createStripeCheckoutSession(
  input: CreateStripeCheckoutSessionInput
): Promise<StripeCheckoutSession> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is missing.");
  }

  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", input.successUrl);
  form.set("cancel_url", input.cancelUrl);
  form.set("client_reference_id", input.adviceSessionId);
  form.set("metadata[advice_session_id]", input.adviceSessionId);
  form.set("metadata[advice_payment_id]", input.advicePaymentId);
  form.set("line_items[0][quantity]", "1");
  form.set("line_items[0][price_data][currency]", "jpy");
  form.set("line_items[0][price_data][unit_amount]", String(input.amountYen));
  form.set("line_items[0][price_data][product_data][name]", toProductName(input.title));

  const paymentMethodTypes = resolveStripeCheckoutPaymentMethodTypes();
  paymentMethodTypes.forEach((type, index) => {
    form.set(`payment_method_types[${index}]`, type);
  });

  if (input.customerEmail) {
    form.set("customer_email", input.customerEmail);
  }

  const response = await fetch(`${STRIPE_API_BASE}/checkout/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: form.toString(),
    cache: "no-store"
  });

  const text = await response.text();
  const payload = parseJson(text);

  if (!response.ok) {
    throw toStripeApiError(payload, response.status);
  }

  if (!isObject(payload) || typeof payload.id !== "string" || typeof payload.url !== "string") {
    throw new StripeApiError("Stripe Checkout session response is invalid.", response.status);
  }

  return {
    id: payload.id,
    url: payload.url,
    paymentMethodTypes
  };
}

function parseSignatureHeader(header: string): { timestamp: number; signatures: string[] } | null {
  const segments = header.split(",");
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const segment of segments) {
    const [rawKey, rawValue] = segment.trim().split("=");
    if (!rawKey || !rawValue) continue;

    if (rawKey === "t") {
      const parsed = Number(rawValue);
      if (Number.isFinite(parsed)) {
        timestamp = parsed;
      }
      continue;
    }

    if (rawKey === "v1") {
      signatures.push(rawValue);
    }
  }

  if (!timestamp || signatures.length === 0) {
    return null;
  }

  return { timestamp, signatures };
}

function safeEqualString(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function assertStripeEvent(payload: unknown): StripeEvent {
  if (!isObject(payload)) {
    throw new StripeSignatureError("Webhook body must be a JSON object.");
  }

  if (typeof payload.id !== "string" || typeof payload.type !== "string" || !isObject(payload.data)) {
    throw new StripeSignatureError("Webhook payload shape is invalid.");
  }

  if (!isObject(payload.data.object)) {
    throw new StripeSignatureError("Webhook event data.object is missing.");
  }

  return payload as StripeEvent;
}

export function verifyStripeWebhookEvent(input: {
  payload: string;
  signatureHeader: string;
  webhookSecret?: string;
  now?: Date;
}): StripeEvent {
  const webhookSecret = input.webhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is missing.");
  }

  const parsedSignature = parseSignatureHeader(input.signatureHeader);
  if (!parsedSignature) {
    throw new StripeSignatureError("Invalid Stripe signature header.");
  }

  const now = input.now ?? new Date();
  const timestampDiff = Math.abs(Math.floor(now.getTime() / 1000) - parsedSignature.timestamp);
  if (timestampDiff > WEBHOOK_TOLERANCE_SECONDS) {
    throw new StripeSignatureError("Webhook signature timestamp is outside tolerance.");
  }

  const signedPayload = `${parsedSignature.timestamp}.${input.payload}`;
  const expectedSignature = createHmac("sha256", webhookSecret).update(signedPayload, "utf8").digest("hex");
  const hasValidSignature = parsedSignature.signatures.some((signature) =>
    safeEqualString(expectedSignature, signature)
  );

  if (!hasValidSignature) {
    throw new StripeSignatureError("Webhook signature verification failed.");
  }

  return assertStripeEvent(parseJson(input.payload));
}
