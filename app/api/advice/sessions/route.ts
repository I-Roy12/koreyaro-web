import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createAdviceSession } from "@/lib/advice/mock-store";
import { estimateAdvicePriceYen } from "@/lib/advice/pricing";
import type { AdviceType } from "@/lib/advice/types";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";
import { protectMutationRequest } from "@/lib/server/csrf";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const rateLimit = checkRequestRateLimit({
    namespace: "advice:sessions:create",
    request,
    identityKey: auth.user.id,
    maxRequests: 10,
    windowMs: 60_000
  });
  if (!rateLimit.ok) {
    return createRateLimitExceededResponse({
      result: rateLimit,
      message: "相談開始の操作が多すぎます。時間を置いて再試行してください。"
    });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON"
        }
      },
      { status: 400 }
    );
  }

  if (!isObject(body)) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_BODY",
          message: "Request body must be an object"
        }
      },
      { status: 400 }
    );
  }

  const type = body.type;
  if (type !== "ai" && type !== "human") {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "type must be ai or human"
        }
      },
      { status: 400 }
    );
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const promptContext = typeof body.promptContext === "string" ? body.promptContext.trim() : "";

  if (!title || !promptContext) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "title and promptContext are required"
        }
      },
      { status: 400 }
    );
  }

  const deepMode = body.deepMode === true;
  const priority = body.priority === true;

  const priceYen =
    typeof body.priceYen === "number"
      ? body.priceYen
      : estimateAdvicePriceYen({ type: type as AdviceType, deepMode, priority });

  let session;
  try {
    session = await createAdviceSession(
      {
        type,
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
        advisorId: typeof body.advisorId === "string" ? body.advisorId : undefined,
        title,
        promptContext,
        commitmentLevelSnapshot:
          typeof body.commitmentLevelSnapshot === "number" ? body.commitmentLevelSnapshot : undefined,
        priceYen
      },
      auth.user
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create advice session";
    return NextResponse.json(
      {
        error: {
          code: "SESSION_CREATE_FAILED",
          message
        }
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      id: session.id,
      status: session.status,
      type: session.type,
      title: session.title,
      priceYen: session.priceYen,
      message: "Advice session draft created"
    },
    { status: 201 }
  );
}
