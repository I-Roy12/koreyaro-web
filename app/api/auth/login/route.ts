import { NextResponse } from "next/server";
import { createSessionToken, getSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { authenticateUser } from "@/lib/auth/store";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";
import { protectMutationRequest } from "@/lib/server/csrf";

type LoginBody = {
  email?: string;
  password?: string;
};

export async function POST(request: Request) {
  try {
    const csrfError = protectMutationRequest(request);
    if (csrfError) {
      return applyNoStore(csrfError);
    }

    const rateLimit = checkRequestRateLimit({
      namespace: "auth:login",
      request,
      maxRequests: 12,
      windowMs: 60_000
    });
    if (!rateLimit.ok) {
      return applyNoStore(
        createRateLimitExceededResponse({
          result: rateLimit,
          message: "ログイン試行が多すぎます。時間を置いて再試行してください。"
        })
      );
    }

    let body: LoginBody;

    try {
      body = (await request.json()) as LoginBody;
    } catch {
      return applyNoStore(
        NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 })
      );
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return applyNoStore(
        NextResponse.json(
          { error: { code: "VALIDATION_ERROR", message: "email and password are required" } },
          { status: 400 }
        )
      );
    }

    const auth = authenticateUser({ email, password });
    if (!auth.user) {
      return applyNoStore(
        NextResponse.json(
          { error: { code: "UNAUTHORIZED", message: auth.error ?? "invalid credentials" } },
          { status: 401 }
        )
      );
    }

    const response = NextResponse.json({ user: auth.user }, { status: 200 });
    response.cookies.set(SESSION_COOKIE_NAME, createSessionToken(auth.user), getSessionCookieOptions());
    return applyNoStore(response);
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/auth/login",
        request,
        error,
        code: "INTERNAL_ERROR"
      })
    );
  }
}
