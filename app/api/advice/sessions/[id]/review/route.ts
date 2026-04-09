import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { addAdviceReview } from "@/lib/advice/mock-store";
import { requireAdviceSessionRequester } from "@/lib/advice/session-access";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

type ReviewBody = {
  rating?: number;
  usefulnessScore?: number;
  commitmentAlignmentScore?: number;
  comment?: string;
};

function invalidScore(value: number | undefined): boolean {
  if (value === undefined) return false;
  return !Number.isFinite(value) || value < 1 || value > 5;
}

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: auth.user.id });
  if ("response" in access) return access.response;

  let body: ReviewBody;
  try {
    body = (await request.json()) as ReviewBody;
  } catch {
    return NextResponse.json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } }, { status: 400 });
  }

  if (invalidScore(body.rating) || invalidScore(body.usefulnessScore) || invalidScore(body.commitmentAlignmentScore)) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "rating/usefulnessScore/commitmentAlignmentScore must be 1..5" } },
      { status: 400 }
    );
  }

  if (body.rating === undefined || body.usefulnessScore === undefined || body.commitmentAlignmentScore === undefined) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "rating/usefulnessScore/commitmentAlignmentScore are required" } },
      { status: 400 }
    );
  }

  const review = await addAdviceReview(
    id,
    {
      rating: body.rating,
      usefulnessScore: body.usefulnessScore,
      commitmentAlignmentScore: body.commitmentAlignmentScore,
      comment: typeof body.comment === "string" ? body.comment : ""
    },
    auth.user
  );

  if (!review) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Advice session not found" } }, { status: 404 });
  }

  return NextResponse.json(
    {
      sessionId: id,
      ...review
    },
    { status: 201 }
  );
}
