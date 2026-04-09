import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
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

  const tasks = [
    {
      id: randomUUID(),
      title: "役割分担を確定する",
      priority: "high",
      dueInDays: 1
    },
    {
      id: randomUUID(),
      title: "期限付きの実行計画を作る",
      priority: "high",
      dueInDays: 2
    },
    {
      id: randomUUID(),
      title: "最重要リスクの対策を1件先に実行",
      priority: "medium",
      dueInDays: 3
    }
  ];

  return NextResponse.json(
    {
      sessionId: id,
      source: access.session.type,
      tasks
    },
    { status: 200 }
  );
}
