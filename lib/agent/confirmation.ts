import { createHmac, timingSafeEqual } from "crypto";

type ConfirmationPayload = {
  action: string;
  actorUserId: string;
  requiredCommitmentLevel: number;
  exp: number;
};

function toBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function fromBase64Url(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

function getSecret(): string {
  const secret = process.env.AGENT_CONFIRMATION_SECRET ?? process.env.AGENT_API_SECRET;
  if (!secret) {
    throw new Error("AGENT_CONFIRMATION_SECRET or AGENT_API_SECRET must be configured");
  }
  return secret;
}

export function issueHighCommitmentConfirmationToken(input: {
  action: string;
  actorUserId: string;
  requiredCommitmentLevel: number;
  ttlSeconds?: number;
}): string {
  const exp = Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? 600);
  const payload: ConfirmationPayload = {
    action: input.action,
    actorUserId: input.actorUserId,
    requiredCommitmentLevel: input.requiredCommitmentLevel,
    exp
  };

  const payloadEncoded = toBase64Url(JSON.stringify(payload));
  const signature = createHmac("sha256", getSecret()).update(payloadEncoded).digest("hex");
  return `${payloadEncoded}.${signature}`;
}

export function verifyHighCommitmentConfirmationToken(input: {
  token: string;
  action: string;
  actorUserId: string;
  requiredCommitmentLevel: number;
}): { ok: true } | { ok: false; message: string } {
  const [payloadEncoded, signature] = input.token.split(".");
  if (!payloadEncoded || !signature) {
    return { ok: false, message: "Invalid confirmation token format" };
  }

  const expected = createHmac("sha256", getSecret()).update(payloadEncoded).digest("hex");
  if (!safeEqual(expected, signature)) {
    return { ok: false, message: "Invalid confirmation token signature" };
  }

  let payload: ConfirmationPayload;
  try {
    payload = JSON.parse(fromBase64Url(payloadEncoded)) as ConfirmationPayload;
  } catch {
    return { ok: false, message: "Invalid confirmation token payload" };
  }

  if (payload.action !== input.action || payload.actorUserId !== input.actorUserId) {
    return { ok: false, message: "Confirmation token does not match action/actor" };
  }

  if (payload.requiredCommitmentLevel !== input.requiredCommitmentLevel) {
    return { ok: false, message: "Confirmation token commitment level mismatch" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp < now) {
    return { ok: false, message: "Confirmation token expired" };
  }

  return { ok: true };
}
