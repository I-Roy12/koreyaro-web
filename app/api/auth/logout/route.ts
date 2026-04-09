import { NextResponse } from "next/server";
import { getSessionClearCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";
import { protectMutationRequest } from "@/lib/server/csrf";

export async function POST(request: Request) {
  try {
    const csrfError = protectMutationRequest(request);
    if (csrfError) {
      return applyNoStore(csrfError);
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(SESSION_COOKIE_NAME, "", getSessionClearCookieOptions());
    return applyNoStore(response);
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/auth/logout",
        request,
        error,
        code: "INTERNAL_ERROR"
      })
    );
  }
}
