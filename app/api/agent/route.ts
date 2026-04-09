import { NextResponse } from "next/server";
import {
  AgentActor,
  AgentActionRequest,
  AgentActionType,
  executeAgentAction
} from "@/lib/domain/agent-actions";
import { authenticateAgentRequest } from "@/lib/agent/auth";
import { issueHighCommitmentConfirmationToken, verifyHighCommitmentConfirmationToken } from "@/lib/agent/confirmation";
import { persistAgentExecution } from "@/lib/agent/persistence";
import { checkAgentRateLimit } from "@/lib/agent/rate-limit";
import { consumeAgentNonce } from "@/lib/agent/replay-protection";
import { createInternalErrorResponse } from "@/lib/server/api-error";

const SUPPORTED_ACTIONS: AgentActionType[] = [
  "project.search",
  "project.create",
  "application.create",
  "advice.start",
  "task.create"
];
const SUPPORTED_SOURCES: AgentActor["source"][] = ["web", "mobile", "assistant", "external_ai_device"];
const HIGH_COMMITMENT = 8;
const MAX_BODY_BYTES = 64 * 1024;
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return NextResponse.json(
      {
        error: {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Content-Type must be application/json"
        }
      },
      { status: 415 }
    );
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Request body exceeds 64KB limit"
        }
      },
      { status: 413 }
    );
  }

  const auth = authenticateAgentRequest(request, rawBody);
  if (!auth.ok) {
    return NextResponse.json(
      {
        error: {
          code: auth.code,
          message: auth.message
        }
      },
      { status: auth.status }
    );
  }

  if (auth.mode === "hmac") {
    if (!auth.nonce) {
      return NextResponse.json(
        {
          error: {
            code: "NONCE_REQUIRED",
            message: "Nonce is required for HMAC authentication"
          }
        },
        { status: 401 }
      );
    }

    const replayCheck = consumeAgentNonce({ clientId: auth.clientId, nonce: auth.nonce });
    if (!replayCheck.ok) {
      return NextResponse.json(
        {
          error: {
            code: "REPLAY_DETECTED",
            message: replayCheck.message
          }
        },
        { status: 409 }
      );
    }
  }

  const rate = checkAgentRateLimit(auth.clientId);
  if (!rate.ok) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: `Rate limit exceeded. Retry after ${rate.retryAfterSeconds} seconds`
        }
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "X-RateLimit-Reset-At": String(rate.resetAt)
        }
      }
    );
  }

  let body: unknown;

  try {
    body = JSON.parse(rawBody) as unknown;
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

  const action = body.action;
  const actor = body.actor;
  const payload = body.payload;

  if (
    typeof action !== "string" ||
    !SUPPORTED_ACTIONS.includes(action as AgentActionType) ||
    !isObject(actor) ||
    typeof actor.userId !== "string" ||
    !UUID_V4_PATTERN.test(actor.userId) ||
    typeof actor.source !== "string" ||
    !SUPPORTED_SOURCES.includes(actor.source as AgentActor["source"]) ||
    !isObject(payload)
  ) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message:
            "Valid action, actor.userId(string), actor.source(string), payload(object) are required"
        }
      },
      { status: 400 }
    );
  }

  const requestBody = {
    action: action as AgentActionType,
    actor: {
      userId: actor.userId,
      source: actor.source as AgentActor["source"],
      deviceId: typeof actor.deviceId === "string" ? actor.deviceId : undefined
    },
    payload
  } satisfies AgentActionRequest;

  if (requestBody.action === "project.create") {
    const requiredLevel =
      typeof payload.requiredCommitmentLevel === "number" ? payload.requiredCommitmentLevel : null;
    if (requiredLevel !== null && requiredLevel >= HIGH_COMMITMENT) {
      const confirmed = payload.confirmed === true;
      const token = typeof payload.confirmationToken === "string" ? payload.confirmationToken : null;

      if (!confirmed || !token) {
        let issuedToken: string;
        try {
          issuedToken = issueHighCommitmentConfirmationToken({
            action: requestBody.action,
            actorUserId: requestBody.actor.userId,
            requiredCommitmentLevel: requiredLevel
          });
        } catch (error) {
          return createInternalErrorResponse({
            route: "/api/agent",
            error,
            code: "SERVER_CONFIGURATION_ERROR",
            details: {
              step: "issue_confirmation_token",
              action: requestBody.action,
              actorUserId: requestBody.actor.userId
            }
          });
        }

        return NextResponse.json(
          {
            error: {
              code: "CONFIRMATION_REQUIRED",
              message: "High-responsibility project requires explicit confirmation"
            },
            confirmation: {
              token: issuedToken,
              requiredCommitmentLevel: requiredLevel,
              instruction: "Resend request with payload.confirmed=true and payload.confirmationToken"
            }
          },
          { status: 409 }
        );
      }

      let verification;
      try {
        verification = verifyHighCommitmentConfirmationToken({
          token,
          action: requestBody.action,
          actorUserId: requestBody.actor.userId,
          requiredCommitmentLevel: requiredLevel
        });
      } catch (error) {
        return createInternalErrorResponse({
          route: "/api/agent",
          error,
          code: "SERVER_CONFIGURATION_ERROR",
          details: {
            step: "verify_confirmation_token",
            action: requestBody.action,
            actorUserId: requestBody.actor.userId
          }
        });
      }

      if (!verification.ok) {
        return NextResponse.json(
          {
            error: {
              code: "INVALID_CONFIRMATION",
              message: verification.message
            }
          },
          { status: 409 }
        );
      }
    }
  }

  const result = executeAgentAction(requestBody);
  void persistAgentExecution({ request: requestBody, result });

  return NextResponse.json(result, { status: result.ok ? 200 : 422 });
}
