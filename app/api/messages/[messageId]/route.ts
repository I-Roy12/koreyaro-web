import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  deleteProjectRoomMessage,
  getProjectRoomMessageOwnership,
  updateProjectRoomMessage
} from "@/lib/projects/mock-room-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ messageId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { messageId } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const ownership = await getProjectRoomMessageOwnership(messageId);
  if (!ownership.found) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Message not found"
        }
      },
      { status: 404 }
    );
  }
  if (!ownership.ownerUserId || ownership.ownerUserId !== auth.user.id) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Only the message sender can edit this message" } },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } },
      { status: 400 }
    );
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json(
      { error: { code: "INVALID_BODY", message: "Request body must be an object" } },
      { status: 400 }
    );
  }

  const text =
    typeof (body as { body?: unknown }).body === "string"
      ? (body as { body: string }).body.trim()
      : "";

  if (!text) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "body is required" } },
      { status: 400 }
    );
  }

  const message = await updateProjectRoomMessage(messageId, text);
  if (!message) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Message not found"
        }
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ message }, { status: 200 });
}

export async function DELETE(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { messageId } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const ownership = await getProjectRoomMessageOwnership(messageId);
  if (!ownership.found) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Message not found"
        }
      },
      { status: 404 }
    );
  }
  if (!ownership.ownerUserId || ownership.ownerUserId !== auth.user.id) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Only the message sender can delete this message" } },
      { status: 403 }
    );
  }

  const deleted = await deleteProjectRoomMessage(messageId);
  if (!deleted) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Message not found"
        }
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
