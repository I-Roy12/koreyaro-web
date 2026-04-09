import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { addProjectRoomMessage, getProjectRoom } from "@/lib/projects/mock-room-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const existing = await getProjectRoom(id);
  if (!existing) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Project room not found"
        }
      },
      { status: 404 }
    );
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

  const text = typeof (body as { body?: unknown }).body === "string"
    ? (body as { body: string }).body.trim()
    : "";

  if (!text) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "body is required" } }, { status: 400 });
  }

  const result = await addProjectRoomMessage(
    id,
    auth.user.name || "You",
    text,
    {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email
    }
  );

  return NextResponse.json(result, { status: 201 });
}
