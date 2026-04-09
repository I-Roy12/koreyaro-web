import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  deleteProjectRoomTask,
  getProjectRoomTaskOwnership,
  updateProjectRoomTask
} from "@/lib/projects/mock-room-store";
import type { ProjectRoomTaskStatus } from "@/lib/projects/types";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ taskId: string }> };

const allowedStatuses: ProjectRoomTaskStatus[] = ["todo", "doing", "done"];

export async function PATCH(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { taskId } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const ownership = await getProjectRoomTaskOwnership(taskId);
  if (!ownership.found) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Task not found" } }, { status: 404 });
  }
  if (!ownership.ownerUserId || ownership.ownerUserId !== auth.user.id) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Only the task owner can edit this task" } },
      { status: 403 }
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

  const rawStatus = (body as { status?: unknown }).status;
  const rawTitle = (body as { title?: unknown }).title;
  const rawDescription = (body as { description?: unknown }).description;
  const rawAssigneeName = (body as { assigneeName?: unknown }).assigneeName;
  const rawDueDate = (body as { dueDate?: unknown }).dueDate;

  const status =
    typeof rawStatus === "string" ? (rawStatus as ProjectRoomTaskStatus) : undefined;
  if (status !== undefined && !allowedStatuses.includes(status)) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "status must be todo|doing|done" } },
      { status: 400 }
    );
  }

  const title = typeof rawTitle === "string" ? rawTitle.trim() : undefined;
  if (rawTitle !== undefined && (!title || title.length === 0)) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "title must not be empty" } },
      { status: 400 }
    );
  }

  const description =
    rawDescription === undefined
      ? undefined
      : rawDescription === null
        ? null
        : typeof rawDescription === "string"
          ? (rawDescription.trim() || null)
          : "__invalid__";

  if (description === "__invalid__") {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "description must be string|null" } },
      { status: 400 }
    );
  }

  const assigneeName =
    rawAssigneeName === undefined
      ? undefined
      : rawAssigneeName === null
        ? null
        : typeof rawAssigneeName === "string"
          ? (rawAssigneeName.trim() || null)
          : "__invalid__";

  if (assigneeName === "__invalid__") {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "assigneeName must be string|null" } },
      { status: 400 }
    );
  }

  const dueDate =
    rawDueDate === undefined
      ? undefined
      : rawDueDate === null
        ? null
        : typeof rawDueDate === "string"
          ? (rawDueDate.trim() || null)
          : "__invalid__";

  if (dueDate === "__invalid__") {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "dueDate must be string|null" } },
      { status: 400 }
    );
  }

  if (
    status === undefined &&
    title === undefined &&
    description === undefined &&
    assigneeName === undefined &&
    dueDate === undefined
  ) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "At least one of status|title|description|assigneeName|dueDate is required"
        }
      },
      { status: 400 }
    );
  }

  const task = await updateProjectRoomTask(taskId, {
    status,
    title,
    description: description === "__invalid__" ? undefined : description,
    assigneeName: assigneeName === "__invalid__" ? undefined : assigneeName,
    dueDate: dueDate === "__invalid__" ? undefined : dueDate
  });
  if (!task) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Task not found" } }, { status: 404 });
  }

  return NextResponse.json({ task }, { status: 200 });
}

export async function DELETE(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { taskId } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const ownership = await getProjectRoomTaskOwnership(taskId);
  if (!ownership.found) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Task not found"
        }
      },
      { status: 404 }
    );
  }
  if (!ownership.ownerUserId || ownership.ownerUserId !== auth.user.id) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Only the task owner can delete this task" } },
      { status: 403 }
    );
  }

  const deleted = await deleteProjectRoomTask(taskId);
  if (!deleted) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Task not found"
        }
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
