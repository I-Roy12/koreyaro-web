import { NextResponse } from "next/server";
import { getProjectById } from "@/lib/projects/mock-project-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const project = await getProjectById(id);

    if (!project) {
      return NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Project not found"
          }
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ project }, { status: 200 });
  } catch (error) {
    return createInternalErrorResponse({
      route: "/api/projects/[id]",
      request,
      error,
      code: "INTERNAL_ERROR",
      message: "プロジェクト取得に失敗しました。再試行してください。"
    });
  }
}
