import { createHmac, timingSafeEqual } from "crypto";

const SIGNATURE_VERSION = "v1";
const MAX_AGE_SECONDS = 300;
const NONCE_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const SIGNATURE_PATTERN = /^v1=[a-f0-9]{64}$/;
function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);

  if (aa.length !== bb.length) {
    return false;
  }

  return timingSafeEqual(aa, bb);
}

export type AgentAuthResult =
  | { ok: true; clientId: string; mode: "api_key" | "hmac"; nonce?: string }
  | { ok: false; status: number; code: string; message: string };

const CLIENT_ID_PATTERN = /^[A-Za-z0-9._:-]{3,80}$/;

function resolveClientId(request: Request, fallback: string): AgentAuthResult | { ok: true; clientId: string } {
  const providedClientId = request.headers.get("x-agent-client-id");
  if (!providedClientId) {
    if (isProduction()) {
      return {
        ok: false,
        status: 401,
        code: "CLIENT_ID_REQUIRED",
        message: "x-agent-client-id is required"
      };
    }

    return { ok: true, clientId: fallback };
  }

  const clientId = providedClientId.trim();
  if (!CLIENT_ID_PATTERN.test(clientId)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CLIENT_ID",
      message: "x-agent-client-id must match /^[A-Za-z0-9._:-]{3,80}$/"
    };
  }

  return { ok: true, clientId };
}

function verifyApiKey(request: Request): AgentAuthResult | null {
  const requiredApiKey = process.env.AGENT_API_KEY;
  if (!requiredApiKey) return null;

  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      code: "AUTH_REQUIRED",
      message: "Authorization: Bearer <AGENT_API_KEY> is required"
    };
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!safeEqual(requiredApiKey, provided)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_API_KEY",
      message: "Invalid agent API key"
    };
  }

  const client = resolveClientId(request, "default-agent-client");
  if (!client.ok) return client;

  return {
    ok: true,
    clientId: client.clientId,
    mode: "api_key"
  };
}

function verifyHmac(request: Request, rawBody: string): AgentAuthResult | null {
  const secret = process.env.AGENT_API_SECRET;
  if (!secret) return null;

  const timestamp = request.headers.get("x-agent-timestamp");
  const signature = request.headers.get("x-agent-signature");
  const nonce = request.headers.get("x-agent-nonce");

  if (!timestamp || !signature || !nonce) {
    return {
      ok: false,
      status: 401,
      code: "HMAC_HEADERS_REQUIRED",
      message: "x-agent-timestamp, x-agent-signature and x-agent-nonce are required"
    };
  }

  if (!NONCE_PATTERN.test(nonce)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_NONCE",
      message: "x-agent-nonce must match /^[A-Za-z0-9._:-]{8,128}$/"
    };
  }

  if (!SIGNATURE_PATTERN.test(signature)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_SIGNATURE",
      message: "x-agent-signature must match /^v1=[a-f0-9]{64}$/"
    };
  }

  if (!/^\d+$/.test(timestamp)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TIMESTAMP",
      message: "x-agent-timestamp must be unix seconds"
    };
  }

  const unix = Number(timestamp);
  if (!Number.isFinite(unix) || !Number.isInteger(unix) || unix <= 0) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TIMESTAMP",
      message: "x-agent-timestamp must be unix seconds"
    };
  }

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - unix) > MAX_AGE_SECONDS) {
    return {
      ok: false,
      status: 401,
      code: "EXPIRED_SIGNATURE",
      message: "Request signature is expired"
    };
  }

  const payloadToSign = `${timestamp}.${nonce}.${rawBody}`;
  const expected = `${SIGNATURE_VERSION}=${createHmac("sha256", secret).update(payloadToSign).digest("hex")}`;
  if (!safeEqual(expected, signature)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_SIGNATURE",
      message: "Invalid HMAC signature"
    };
  }

  const client = resolveClientId(request, "hmac-agent-client");
  if (!client.ok) return client;

  return {
    ok: true,
    clientId: client.clientId,
    mode: "hmac",
    nonce
  };
}

export function authenticateAgentRequest(request: Request, rawBody: string): AgentAuthResult {
  const hasAuthHeader = request.headers.has("authorization");
  const hasAnyHmacHeader =
    request.headers.has("x-agent-timestamp") ||
    request.headers.has("x-agent-signature") ||
    request.headers.has("x-agent-nonce");
  const hasApiKeyConfig = Boolean(process.env.AGENT_API_KEY);
  const hasHmacConfig = Boolean(process.env.AGENT_API_SECRET);

  if (hasAuthHeader && hasAnyHmacHeader) {
    return {
      ok: false,
      status: 400,
      code: "AMBIGUOUS_AUTH",
      message: "Use either Authorization Bearer auth or HMAC headers, not both"
    };
  }

  if (hasAuthHeader) {
    if (!hasApiKeyConfig) {
      return {
        ok: false,
        status: 401,
        code: "API_KEY_AUTH_NOT_CONFIGURED",
        message: "AGENT_API_KEY is not configured"
      };
    }

    const apiKeyCheck = verifyApiKey(request);
    if (apiKeyCheck) return apiKeyCheck;
  }

  if (hasAnyHmacHeader) {
    if (!hasHmacConfig) {
      return {
        ok: false,
        status: 401,
        code: "HMAC_AUTH_NOT_CONFIGURED",
        message: "AGENT_API_SECRET is not configured"
      };
    }

    const hmacCheck = verifyHmac(request, rawBody);
    if (hmacCheck) return hmacCheck;
  }

  if (hasApiKeyConfig && !hasHmacConfig) {
    const apiKeyCheck = verifyApiKey(request);
    if (apiKeyCheck) return apiKeyCheck;
  }

  if (hasHmacConfig && !hasApiKeyConfig) {
    const hmacCheck = verifyHmac(request, rawBody);
    if (hmacCheck) return hmacCheck;
  }

  if (hasApiKeyConfig && hasHmacConfig) {
    return {
      ok: false,
      status: 401,
      code: "AUTH_REQUIRED",
      message: "Provide Authorization: Bearer <AGENT_API_KEY> or valid HMAC headers"
    };
  }

  return {
    ok: false,
    status: 500,
    code: "AGENT_AUTH_NOT_CONFIGURED",
    message: "Set AGENT_API_KEY or AGENT_API_SECRET on the server"
  };
}
