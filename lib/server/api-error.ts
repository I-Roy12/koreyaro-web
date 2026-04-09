import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { applyNoStore } from "@/lib/server/no-store";

type ApiErrorResponseOptions = {
  status: number;
  code: string;
  message: string;
  route: string;
  request?: Request;
  error?: unknown;
  details?: Record<string, unknown>;
  noStore?: boolean;
};

type InternalErrorOptions = {
  route: string;
  error: unknown;
  request?: Request;
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
  noStore?: boolean;
};

function errorId(): string {
  return randomUUID();
}

function requestId(): string {
  return randomUUID();
}

function sanitizeHeaderId(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 128);
}

function resolveRequestId(request?: Request): string {
  const fromHeader = sanitizeHeaderId(request?.headers.get("x-request-id") ?? null);
  return fromHeader ?? requestId();
}

function normalizeError(error: unknown): { name: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack
    };
  }

  return {
    name: "UnknownError",
    message: typeof error === "string" ? error : "unknown error"
  };
}

export function apiErrorResponse(options: ApiErrorResponseOptions): NextResponse {
  const id = errorId();
  const reqId = resolveRequestId(options.request);

  if (options.error !== undefined) {
    const normalized = normalizeError(options.error);
    const url = options.request ? new URL(options.request.url) : null;
    // eslint-disable-next-line no-console
    console.error(`[api-error] ${options.route} requestId=${reqId} errorId=${id}`, {
      status: options.status,
      code: options.code,
      requestId: reqId,
      method: options.request?.method,
      path: url?.pathname,
      query: url?.search,
      details: options.details,
      error: normalized
    });
  }

  const response = NextResponse.json(
    {
      error: {
        code: options.code,
        message: options.message,
        errorId: id,
        requestId: reqId,
        ...(options.details ? { details: options.details } : {})
      }
    },
    { status: options.status }
  );

  response.headers.set("X-Request-Id", reqId);
  response.headers.set("X-Error-Id", id);

  return options.noStore ? applyNoStore(response) : response;
}

export function createInternalErrorResponse(options: InternalErrorOptions): NextResponse {
  return apiErrorResponse({
    status: 500,
    code: options.code ?? "INTERNAL_ERROR",
    message: options.message ?? "Internal Server Error",
    route: options.route,
    request: options.request,
    error: options.error,
    details: options.details,
    noStore: options.noStore
  });
}
