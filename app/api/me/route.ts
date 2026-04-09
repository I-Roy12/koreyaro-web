import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { withServerTimeout } from "@/lib/server/promise-timeout";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";

const AUTH_API_TIMEOUT_MS = 3_000;

export async function GET(request: Request) {
  let user = null;
  try {
    user = await withServerTimeout(getCurrentUser(), AUTH_API_TIMEOUT_MS, "me request timed out");
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/me",
        request,
        error,
        code: "INTERNAL_ERROR",
        message: "認証情報の取得に失敗しました。再試行してください。"
      })
    );
  }
  if (!user) {
    return applyNoStore(
      NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "login required"
          }
        },
        { status: 401 }
      )
    );
  }

  return applyNoStore(NextResponse.json({ user }, { status: 200 }));
}
