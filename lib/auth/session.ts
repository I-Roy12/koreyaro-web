import { createHmac, timingSafeEqual } from "crypto";
import type { PublicUser } from "@/lib/auth/store";

export const SESSION_COOKIE_NAME = "koreyaro_session";
const DEFAULT_SESSION_SECRET = "dev-session-secret-change-me";
let warnedAboutDefaultSecret = false;
function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
const SESSION_MAX_AGE = 60 * 60 * 24 * 14;
const MAX_SESSION_TOKEN_LENGTH = 4096;

type SessionPayload = {
  user: PublicUser;
  exp: number;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidPublicUser(value: unknown): value is PublicUser {
  if (!isObject(value)) return false;

  const { id, name, email, createdAt } = value;
  if (typeof id !== "string" || id.length === 0 || id.length > 128) return false;
  if (typeof name !== "string" || name.length === 0 || name.length > 200) return false;
  if (typeof email !== "string" || email.length === 0 || email.length > 320) return false;
  if (typeof createdAt !== "string" || createdAt.length === 0 || createdAt.length > 64) return false;

  return true;
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) return configured;

  if (isProduction() && !warnedAboutDefaultSecret) {
    warnedAboutDefaultSecret = true;
    // Keep local/prototype environments working even when SESSION_SECRET is missing.
    // Production deployments should still set SESSION_SECRET explicitly.
    // eslint-disable-next-line no-console
    console.warn("SESSION_SECRET is not configured; using development fallback secret.");
  }

  return DEFAULT_SESSION_SECRET;
}

function cookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE
  };
}

export function getSessionCookieOptions() {
  return cookieBaseOptions();
}

function cookieClearOptions() {
  return {
    ...cookieBaseOptions(),
    maxAge: 0,
    expires: new Date(0)
  };
}

export function getSessionClearCookieOptions() {
  return cookieClearOptions();
}

function sign(value: string): string {
  return createHmac("sha256", getSessionSecret()).update(value).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

function encodeSessionToken(user: PublicUser): string {
  const payload: SessionPayload = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE
  };
  const payloadEncoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(payloadEncoded);
  return `${payloadEncoded}.${signature}`;
}

export function createSessionToken(user: PublicUser): string {
  return encodeSessionToken(user);
}

function decodeSessionToken(token: string | undefined): PublicUser | null {
  if (!token) return null;
  if (token.length > MAX_SESSION_TOKEN_LENGTH) return null;
  const [payloadEncoded, signature] = token.split(".");
  if (!payloadEncoded || !signature) return null;

  let expected: string;
  try {
    expected = sign(payloadEncoded);
  } catch {
    return null;
  }
  if (!safeEqual(expected, signature)) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(payloadEncoded, "base64url").toString("utf8")) as unknown;
  } catch {
    return null;
  }

  if (!isObject(payload)) return null;
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return null;
  if (!isValidPublicUser(payload.user)) return null;

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp < now) return null;

  return payload.user;
}

export async function setLoginSession(user: PublicUser): Promise<string> {
  const token = encodeSessionToken(user);
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, cookieBaseOptions());
  return token;
}

export async function clearLoginSession(): Promise<void> {
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", cookieClearOptions());
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return decodeSessionToken(token);
  } catch {
    // Fail closed: treat cookie read errors as unauthenticated instead of surfacing 500.
    return null;
  }
}
