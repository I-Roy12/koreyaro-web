import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { isModerationAdmin } from "@/lib/moderation/admin";
import { type ModerationReportStatus, updateModerationReportStatus } from "@/lib/moderation/mock-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

type Body = {
  status?: unknown;
};

const ALLOWED_STATUSES: ModerationReportStatus[] = ["open", "reviewing", "resolved"];

function isModerationReportStatus(value: unknown): value is ModerationReportStatus {
  return typeof value === "string" && ALLOWED_STATUSES.includes(value as ModerationReportStatus);
}

export async function PATCH(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  if (!isModerationAdmin(auth.user)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Admin permission is required" } },
      { status: 403 }
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 });
  }

  if (!isModerationReportStatus(body.status)) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "status must be one of open|reviewing|resolved" } },
      { status: 400 }
    );
  }

  const { id } = await params;
  const reportId = id.trim();
  if (!reportId) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "report id is required" } }, { status: 400 });
  }

  const report = updateModerationReportStatus({
    reportId,
    status: body.status
  });
  if (!report) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Report not found" } },
      { status: 404 }
    );
  }

  return NextResponse.json({ report }, { status: 200 });
}
