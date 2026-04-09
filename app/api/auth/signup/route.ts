import { NextResponse } from "next/server";
import { createSessionToken, getSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { createUser } from "@/lib/auth/store";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";
import { protectMutationRequest } from "@/lib/server/csrf";

type SignupBody = {
  name?: string;
  email?: string;
  password?: string;
};

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(request: Request) {
  try {
    const csrfError = protectMutationRequest(request);
    if (csrfError) {
      return applyNoStore(csrfError);
    }

    const rateLimit = checkRequestRateLimit({
      namespace: "auth:signup",
      request,
      maxRequests: 8,
      windowMs: 60_000
    });
    if (!rateLimit.ok) {
      return applyNoStore(
        createRateLimitExceededResponse({
          result: rateLimit,
          message: "アカウント作成試行が多すぎます。時間を置いて再試行してください。"
        })
      );
    }

    let body: SignupBody;

    try {
      body = (await request.json()) as SignupBody;
    } catch {
      return applyNoStore(
        NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 })
      );
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!name || !email || !password) {
      return applyNoStore(
        NextResponse.json(
          { error: { code: "VALIDATION_ERROR", message: "name, email, password are required" } },
          { status: 400 }
        )
      );
    }

    if (!validateEmail(email)) {
      return applyNoStore(
        NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "invalid email format" } }, { status: 400 })
      );
    }

    if (password.length < 8) {
      return applyNoStore(
        NextResponse.json(
          { error: { code: "VALIDATION_ERROR", message: "password must be at least 8 characters" } },
          { status: 400 }
        )
      );
    }

    const result = createUser({ name, email, password });
    if (!result.user) {
      return applyNoStore(
        NextResponse.json(
          { error: { code: "CONFLICT", message: result.error ?? "failed to create user" } },
          { status: 409 }
        )
      );
    }

    const response = NextResponse.json({ user: result.user }, { status: 201 });
    response.cookies.set(SESSION_COOKIE_NAME, createSessionToken(result.user), getSessionCookieOptions());
    return applyNoStore(response);
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/auth/signup",
        request,
        error,
        code: "INTERNAL_ERROR"
      })
    );
  }
}
