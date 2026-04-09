import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createProjectRoomTask, getProjectRoom } from "@/lib/projects/mock-room-store";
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

  const title = typeof (body as { title?: unknown }).title === "string"
    ? (body as { title: string }).title.trim()
    : "";

  if (!title) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "title is required" } }, { status: 400 });
  }

  const description = typeof (body as { description?: unknown }).description === "string"
    ? (body as { description: string }).description.trim()
    : undefined;

  const assigneeName = typeof (body as { assigneeName?: unknown }).assigneeName === "string"
    ? (body as { assigneeName: string }).assigneeName.trim()
    : undefined;

  const dueDate = typeof (body as { dueDate?: unknown }).dueDate === "string"
    ? (body as { dueDate: string }).dueDate
    : undefined;

  const result = await createProjectRoomTask({
    projectId: id,
    title,
    description,
    assigneeName: assigneeName || auth.user.name,
    dueDate,
    assignee: {
      id: auth.user.id,
      name: assigneeName || auth.user.name,
      email: auth.user.email
    }
  });

  return NextResponse.json(result, { status: 201 });
}
