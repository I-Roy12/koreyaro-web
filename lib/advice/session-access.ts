import { NextResponse } from "next/server";
import type { AdviceSession } from "@/lib/advice/types";
import { getAdviceSession } from "@/lib/advice/mock-store";

type SessionAccessResult =
  | { session: AdviceSession }
  | {
      response: NextResponse;
    };

export async function requireAdviceSessionRequester(input: {
  sessionId: string;
  requesterUserId: string;
}): Promise<SessionAccessResult> {
  const session = await getAdviceSession(input.sessionId);
  if (!session) {
    return {
      response: NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Advice session not found"
          }
        },
        { status: 404 }
      )
    };
  }

  if (session.requesterId && session.requesterId !== input.requesterUserId) {
    return {
      response: NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "You do not have access to this advice session"
          }
        },
        { status: 403 }
      )
    };
  }

  return { session };
}
