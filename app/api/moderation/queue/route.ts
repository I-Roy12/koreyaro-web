import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { isModerationAdmin } from "@/lib/moderation/admin";
import { listModerationReports } from "@/lib/moderation/mock-store";

export async function GET(request: Request) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  if (!isModerationAdmin(auth.user)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Admin permission is required" } },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const limitRaw = Number(url.searchParams.get("limit"));
  const limit = Number.isFinite(limitRaw) ? limitRaw : 50;
  const statusRaw = url.searchParams.get("status");
  const status = statusRaw === "open" || statusRaw === "reviewing" || statusRaw === "resolved" ? statusRaw : undefined;

  const items = listModerationReports({ status, limit });
  return NextResponse.json({ items }, { status: 200 });
}
