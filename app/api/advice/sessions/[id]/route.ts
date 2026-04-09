import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { requireAdviceSessionRequester } from "@/lib/advice/session-access";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Params) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const { id } = await params;
  const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: auth.user.id });
  if ("response" in access) return access.response;

  return NextResponse.json(access.session, { status: 200 });
}
