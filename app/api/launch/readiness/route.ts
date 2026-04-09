import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getLaunchReadiness } from "@/lib/launch/readiness";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";

export async function GET(request: Request) {
  try {
    const launch = getLaunchReadiness();
    const user = await getCurrentUser();
    const redacted = launch.mode === "production" && !user;

    const responsePayload = redacted
      ? {
          mode: launch.mode,
          ready: launch.ready,
          requiredTotal: launch.requiredTotal,
          requiredCompleted: launch.requiredCompleted,
          requiredRemaining: launch.requiredRemaining,
          redacted: true,
          sections: launch.sections.map((section) => ({
            id: section.id,
            label: section.label,
            ready: section.ready
          }))
        }
      : {
          ...launch,
          redacted: false
        };

    return applyNoStore(
      NextResponse.json(
        {
          launch: responsePayload
        },
        { status: 200 }
      )
    );
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/launch/readiness",
        request,
        error,
        message: "ローンチ準備状態の取得に失敗しました。",
        code: "INTERNAL_ERROR"
      })
    );
  }
}
