import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  deleteProjectAvailabilitySlot,
  getProjectAvailabilitySlotOwnership
} from "@/lib/projects/mock-room-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string; slotId: string }> };

export async function DELETE(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { slotId } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const ownership = await getProjectAvailabilitySlotOwnership(slotId);
  if (!ownership.found) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Availability slot not found" } },
      { status: 404 }
    );
  }

  if (ownership.ownerUserId !== auth.user.id) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "You can only delete your own availability slots" } },
      { status: 403 }
    );
  }

  const deleted = await deleteProjectAvailabilitySlot(slotId);
  if (!deleted) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Availability slot not found" } },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
