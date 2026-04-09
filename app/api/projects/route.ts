import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createProject, listProjects } from "@/lib/projects/mock-project-store";
import { isSupportedRegion, normalizeRegionInput, REGION_ALL } from "@/lib/projects/regions";
import { withServerTimeout } from "@/lib/server/promise-timeout";
import { apiErrorResponse } from "@/lib/server/api-error";
import { protectMutationRequest } from "@/lib/server/csrf";

const PROJECTS_API_TIMEOUT_MS = 7_000;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const regionQuery = normalizeRegionInput(url.searchParams.get("region"));
  const region = regionQuery === REGION_ALL ? undefined : regionQuery;
  if (region && !isSupportedRegion(region)) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "region must be a supported prefecture"
        }
      },
      { status: 400 }
    );
  }
  try {
    const items = await withServerTimeout(
      listProjects({ region }),
      PROJECTS_API_TIMEOUT_MS,
      "project list request timed out"
    );
    return NextResponse.json({ items });
  } catch (error) {
    return apiErrorResponse({
      status: 504,
      code: "FETCH_TIMEOUT",
      message: "プロジェクト一覧の取得がタイムアウトしました。再試行してください。",
      route: "/api/projects",
      request,
      error
    });
  }
}

export async function POST(request: Request) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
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

  if (typeof body !== "object" || body === null) {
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

  const payload = body as {
    title?: unknown;
    summary?: unknown;
    budgetYen?: unknown;
    deadline?: unknown;
    category?: unknown;
    region?: unknown;
    requiredCommitmentLevel?: unknown;
  };

  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const summary = typeof payload.summary === "string" ? payload.summary.trim() : "";
  const requiredCommitmentLevel =
    typeof payload.requiredCommitmentLevel === "number" ? payload.requiredCommitmentLevel : null;

  if (!title || !summary || !requiredCommitmentLevel) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "title, summary, requiredCommitmentLevel are required"
        }
      },
      { status: 400 }
    );
  }

  if (requiredCommitmentLevel < 1 || requiredCommitmentLevel > 10) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "requiredCommitmentLevel must be between 1 and 10"
        }
      },
      { status: 400 }
    );
  }

  const region = normalizeRegionInput(payload.region);
  if (region && !isSupportedRegion(region)) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "region must be a supported prefecture"
        }
      },
      { status: 400 }
    );
  }

  let project;
  try {
    project = await withServerTimeout(
      createProject(
        {
          title,
          summary,
          budgetYen: typeof payload.budgetYen === "number" ? payload.budgetYen : undefined,
          deadline: typeof payload.deadline === "string" ? payload.deadline : undefined,
          category: typeof payload.category === "string" ? payload.category : undefined,
          region,
          requiredCommitmentLevel
        },
        auth.user
      ),
      PROJECTS_API_TIMEOUT_MS,
      "project create request timed out"
    );
  } catch (error) {
    return apiErrorResponse({
      status: 504,
      code: "FETCH_TIMEOUT",
      message: "プロジェクト作成がタイムアウトしました。再試行してください。",
      route: "/api/projects",
      request,
      error
    });
  }

  return NextResponse.json({ project }, { status: 201 });
}
