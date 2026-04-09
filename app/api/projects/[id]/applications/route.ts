import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  createApplication,
  getRequiredCommitmentLevel,
  listApplications
} from "@/lib/projects/mock-application-store";
import { protectMutationRequest } from "@/lib/server/csrf";

type Params = { params: Promise<{ id: string }> };

type ApplicationPayload = {
  message?: string;
  commitmentLevel?: number;
  availableDaysPerWeek?: number;
  availableHoursPerDay?: number;
  availableHoursPerWeek?: number;
};

function validateCommitmentLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 10;
}

function validateAvailableDaysPerWeek(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 7;
}

function validateAvailableHoursPerDay(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 24;
}

export async function GET(_: Request, { params }: Params) {
  const { id } = await params;
  const requiredCommitmentLevel = await getRequiredCommitmentLevel(id);
  const items = await listApplications(id);

  return NextResponse.json({ requiredCommitmentLevel, items }, { status: 200 });
}

export async function POST(request: Request, { params }: Params) {
  const csrfError = protectMutationRequest(request);
  if (csrfError) return csrfError;

  const { id } = await params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  let body: ApplicationPayload;
  try {
    body = (await request.json()) as ApplicationPayload;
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

  if (!validateCommitmentLevel(body.commitmentLevel)) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "commitmentLevel must be between 1 and 10"
        }
      },
      { status: 400 }
    );
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "message is required"
        }
      },
      { status: 400 }
    );
  }

  const hasNewAvailabilityFields = body.availableDaysPerWeek !== undefined || body.availableHoursPerDay !== undefined;
  if (hasNewAvailabilityFields) {
    if (!validateAvailableDaysPerWeek(body.availableDaysPerWeek)) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "availableDaysPerWeek must be between 1 and 7"
          }
        },
        { status: 400 }
      );
    }

    if (!validateAvailableHoursPerDay(body.availableHoursPerDay)) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "availableHoursPerDay must be between 1 and 24"
          }
        },
        { status: 400 }
      );
    }
  }

  const availableHoursPerWeek =
    hasNewAvailabilityFields && validateAvailableDaysPerWeek(body.availableDaysPerWeek) && validateAvailableHoursPerDay(body.availableHoursPerDay)
      ? body.availableDaysPerWeek * body.availableHoursPerDay
      : typeof body.availableHoursPerWeek === "number"
        ? body.availableHoursPerWeek
        : undefined;

  const created = await createApplication({
    projectId: id,
    applicantName: auth.user.name,
    applicantId: auth.user.id,
    applicantEmail: auth.user.email,
    message,
    commitmentLevel: body.commitmentLevel,
    availableDaysPerWeek:
      validateAvailableDaysPerWeek(body.availableDaysPerWeek) ? body.availableDaysPerWeek : undefined,
    availableHoursPerDay:
      validateAvailableHoursPerDay(body.availableHoursPerDay) ? body.availableHoursPerDay : undefined,
    availableHoursPerWeek
  });

  const required = await getRequiredCommitmentLevel(id);

  return NextResponse.json(
    {
      application: created,
      warning:
        created.commitmentLevel < required
          ? `Applicant commitment(${created.commitmentLevel}) is lower than required(${required}).`
          : null
    },
    { status: 201 }
  );
}
