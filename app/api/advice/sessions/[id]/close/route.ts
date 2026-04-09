import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { closeAdviceSession } from "@/lib/advice/mock-store";
import { requireAdviceSessionRequester } from "@/lib/advice/session-access";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: auth.user.id });
  if ("response" in access) return access.response;

  const session = await closeAdviceSession(id);

  if (!session) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Advice session not found"
        }
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ sessionId: id, status: session.status }, { status: 200 });
}
