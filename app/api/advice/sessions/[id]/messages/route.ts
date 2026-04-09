import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getAiProvider } from "@/lib/ai/provider";
import type { AdviceSession } from "@/lib/advice/types";
import { addAdviceMessage, getAdviceSession } from "@/lib/advice/mock-store";
import { requireAdviceSessionRequester } from "@/lib/advice/session-access";
import { createInternalErrorResponse } from "@/lib/server/api-error";
import { checkRequestRateLimit, createRateLimitExceededResponse } from "@/lib/server/request-rate-limit";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

const AI_FALLBACK_REPLY =
  "いま応答生成が不安定なため、先に進行用の整理をします。目的・期限・最初の1アクションを1行ずつ送ってください。受け取り次第、具体案を返します。";

function buildMessagesForAi(session: AdviceSession): Array<{ role: "system" | "user" | "assistant"; content: string }> {
  const context = [
    `相談タイトル: ${session.title}`,
    `相談背景: ${session.promptContext}`,
    `セッション種別: ${session.type}`,
    session.commitmentLevelSnapshot ? `責任レベル: ${session.commitmentLevelSnapshot}` : null
  ]
    .filter(Boolean)
    .join("\n");

  const history = session.messages
    .filter((message) => message.body.trim().length > 0)
    .map((message): { role: "user" | "assistant"; content: string } => ({
      role: message.role === "requester" ? "user" : "assistant",
      content: message.body
    }));

  return [
    {
      role: "system",
      content:
        "あなたは日本語で助言する実務アドバイザーです。短く具体的に、次の実行手順が分かる回答を返してください。断定しすぎず、必要なら確認質問を1つだけ含めてください。"
    },
    {
      role: "user",
      content: `以下は相談セッションの前提です。\n${context}`
    },
    ...history
  ];
}

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const rateLimit = checkRequestRateLimit({
    namespace: "advice:messages:create",
    request,
    identityKey: `${auth.user.id}:${id}`,
    maxRequests: 20,
    windowMs: 60_000
  });
  if (!rateLimit.ok) {
    return createRateLimitExceededResponse({
      result: rateLimit,
      message: "メッセージ送信が多すぎます。少し待ってから再試行してください。"
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: { code: "INVALID_BODY", message: "Request body must be an object" } }, { status: 400 });
  }

  const message = typeof (body as { body?: unknown }).body === "string" ? (body as { body: string }).body.trim() : "";
  if (!message) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "body is required" } }, { status: 400 });
  }

  const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: auth.user.id });
  if ("response" in access) return access.response;

  const requesterMessage = await addAdviceMessage(id, "requester", message, auth.user);
  if (!requesterMessage) {
    return NextResponse.json({ error: { code: "SESSION_CLOSED", message: "Advice session is closed" } }, { status: 409 });
  }

  let autoReplyBody = AI_FALLBACK_REPLY;
  const sessionAfterRequesterMessage = await getAdviceSession(id);
  if (sessionAfterRequesterMessage) {
    try {
      const provider = getAiProvider();
      const result = await provider.generateText({
        messages: buildMessagesForAi(sessionAfterRequesterMessage),
        temperature: 0.4,
        maxOutputTokens: 400
      });
      if (result.text.trim()) {
        autoReplyBody = result.text.trim();
      }
    } catch (error) {
      console.error("[advice/messages] failed to generate AI reply, using fallback", error);
    }
  } else {
    console.error("[advice/messages] session disappeared after requester message", { sessionId: id });
  }

  const autoReply = await addAdviceMessage(id, "advisor", autoReplyBody);
  if (!autoReply) {
    return createInternalErrorResponse({
      route: "/api/advice/sessions/[id]/messages",
      error: new Error("advisor auto reply was not persisted"),
      code: "REPLY_SAVE_FAILED",
      details: { sessionId: id }
    });
  }

  return NextResponse.json(
    {
      accepted: requesterMessage,
      autoReply
    },
    { status: 201 }
  );
}
