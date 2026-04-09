import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getPaymentReadiness } from "@/lib/payments/readiness";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";

export async function GET(request: Request) {
  try {
    const readiness = getPaymentReadiness();
    const user = await getCurrentUser();
    const isProduction = readiness.mode === "production";
    const redacted = isProduction && !user;

    const payment = redacted
      ? {
          provider: readiness.provider,
          ready: readiness.ready,
          mode: readiness.mode,
          paymentMethodTypes: readiness.paymentMethodTypes,
          redacted: true
        }
      : {
          ...readiness,
          redacted: false
        };

    return applyNoStore(
      NextResponse.json(
        {
          payment
        },
        { status: 200 }
      )
    );
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/payments/readiness",
        request,
        error,
        message: "決済設定状態の取得に失敗しました。",
        code: "INTERNAL_ERROR"
      })
    );
  }
}
