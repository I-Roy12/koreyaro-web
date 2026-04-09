import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { removeUserBlock } from "@/lib/moderation/mock-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ userId: string }> };

export async function DELETE(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const { userId } = await params;
  const blockedUserId = userId.trim();
  if (!blockedUserId || blockedUserId.length > 128) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "userId must be <= 128 chars" } },
      { status: 400 }
    );
  }

  const deleted = removeUserBlock({
    blockerUserId: auth.user.id,
    blockedUserId
  });

  if (!deleted) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Block relation not found" } },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
