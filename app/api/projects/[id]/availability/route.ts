import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createProjectAvailabilitySlot, getProjectRoom } from "@/lib/projects/mock-room-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

function parseInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const room = await getProjectRoom(id);

  if (!room) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Project room not found" } },
      { status: 404 }
    );
  }

  return NextResponse.json({ availabilitySlots: room.availabilitySlots }, { status: 200 });
}

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const existing = await getProjectRoom(id);
  if (!existing) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Project room not found" } },
      { status: 404 }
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

  const dayOfWeek = parseInteger((body as { dayOfWeek?: unknown }).dayOfWeek);
  const startHour = parseInteger((body as { startHour?: unknown }).startHour);
  const endHour = parseInteger((body as { endHour?: unknown }).endHour);

  if (!dayOfWeek || dayOfWeek < 1 || dayOfWeek > 7) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "dayOfWeek must be an integer between 1 and 7" } },
      { status: 400 }
    );
  }

  if (startHour === null || startHour < 6 || startHour > 23) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "startHour must be an integer between 6 and 23" } },
      { status: 400 }
    );
  }

  if (endHour === null || endHour < 7 || endHour > 24 || endHour <= startHour) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "endHour must be an integer between 7 and 24 and later than startHour" } },
      { status: 400 }
    );
  }

  const result = await createProjectAvailabilitySlot({
    projectId: id,
    user: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email
    },
    dayOfWeek: dayOfWeek as 1 | 2 | 3 | 4 | 5 | 6 | 7,
    startHour,
    endHour
  });

  return NextResponse.json(result, { status: 201 });
}
