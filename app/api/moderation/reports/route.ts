import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createModerationReport, type ModerationTargetType } from "@/lib/moderation/mock-store";
import { protectMutationRequest } from "@/lib/server/csrf";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";

const TARGET_TYPES: ModerationTargetType[] = ["project", "message", "user", "advice_session"];

function isModerationTargetType(value: unknown): value is ModerationTargetType {
  return typeof value === "string" && TARGET_TYPES.includes(value as ModerationTargetType);
}

type ReportBody = {
  targetType?: unknown;
  targetId?: unknown;
  reason?: unknown;
  details?: unknown;
};

export async function POST(request: Request) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const rateLimit = checkRequestRateLimit({
    namespace: "moderation:report:create",
    request,
    identityKey: auth.user.id,
    maxRequests: 20,
    windowMs: 60_000
  });
  if (!rateLimit.ok) {
    return createRateLimitExceededResponse({
      result: rateLimit,
      message: "通報操作が多すぎます。少し待ってから再試行してください。"
    });
  }

  let body: ReportBody;
  try {
    body = (await request.json()) as ReportBody;
  } catch {
    return NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 });
  }

  if (!isModerationTargetType(body.targetType)) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "targetType must be one of project|message|user|advice_session" } },
      { status: 400 }
    );
  }

  const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const details = typeof body.details === "string" ? body.details.trim() : "";

  if (!targetId || targetId.length > 128) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "targetId is required and must be <= 128 chars" } },
      { status: 400 }
    );
  }

  if (!reason || reason.length > 120) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "reason is required and must be <= 120 chars" } },
      { status: 400 }
    );
  }

  if (details.length > 2000) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "details must be <= 2000 chars" } },
      { status: 400 }
    );
  }

  const report = createModerationReport({
    reporterUserId: auth.user.id,
    reporterName: auth.user.name,
    reporterEmail: auth.user.email,
    targetType: body.targetType,
    targetId,
    reason,
    details
  });

  return NextResponse.json({ report }, { status: 201 });
}
