import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { updateApplicationStatus } from "@/lib/projects/mock-application-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const updated = await updateApplicationStatus(id, "accepted");
  if (!updated) {
    return NextResponse.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Application not found"
        }
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ application: updated }, { status: 200 });
}
