import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createUserBlock, listBlockedUsers } from "@/lib/moderation/mock-store";
import { protectMutationRequest } from "@/lib/server/csrf";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";

type BlockBody = {
  userId?: unknown;
};

export async function GET() {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const items = listBlockedUsers(auth.user.id);
  return NextResponse.json({ items }, { status: 200 });
}

export async function POST(request: Request) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const rateLimit = checkRequestRateLimit({
    namespace: "moderation:block:create",
    request,
    identityKey: auth.user.id,
    maxRequests: 30,
    windowMs: 60_000
  });
  if (!rateLimit.ok) {
    return createRateLimitExceededResponse({
      result: rateLimit,
      message: "ブロック操作が多すぎます。少し待ってから再試行してください。"
    });
  }

  let body: BlockBody;
  try {
    body = (await request.json()) as BlockBody;
  } catch {
    return NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 });
  }

  const blockedUserId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!blockedUserId || blockedUserId.length > 128) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "userId is required and must be <= 128 chars" } },
      { status: 400 }
    );
  }
  if (blockedUserId === auth.user.id) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "You cannot block yourself" } },
      { status: 400 }
    );
  }

  const result = createUserBlock({
    blockerUserId: auth.user.id,
    blockedUserId
  });

  return NextResponse.json(
    {
      block: result.block,
      created: result.created
    },
    { status: result.created ? 201 : 200 }
  );
}
