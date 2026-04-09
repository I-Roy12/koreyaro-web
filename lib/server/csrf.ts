import { NextResponse } from "next/server";

const DEFAULT_ERROR_MESSAGE = "不正なオリジンからのリクエストは許可されていません。";

type CsrfProtectionOptions = {
  allowMissingOrigin?: boolean;
  errorMessage?: string;
};

type CsrfValidationSuccess = {
  ok: true;
};

type CsrfValidationFailure = {
  ok: false;
  reason: "INVALID_ORIGIN_HEADER" | "INVALID_REFERER_HEADER" | "ORIGIN_MISMATCH" | "REQUEST_ORIGIN_UNAVAILABLE";
};

type CsrfValidationResult = CsrfValidationSuccess | CsrfValidationFailure;

function parseHttpOrigin(input: string): string | null {
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function parseTrustedOriginsFromEnv(): string[] {
  const raw = process.env.CSRF_TRUSTED_ORIGINS?.trim();
  if (!raw) return [];

  return raw
    .split(",")
    .map((part) => parseHttpOrigin(part.trim()))
    .filter((origin): origin is string => Boolean(origin));
}

function resolveRequestOrigin(request: Request): string | null {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();

  if (forwardedProto && forwardedHost) {
    const forwardedOrigin = parseHttpOrigin(`${forwardedProto}://${forwardedHost}`);
    if (forwardedOrigin) return forwardedOrigin;
  }

  try {
    return new URL(request.url).origin;
  } catch {
    return null;
  }
}

function resolveSourceOrigin(request: Request): { origin: string | null; invalid: boolean } {
  const originHeader = request.headers.get("origin");
  if (originHeader && originHeader.trim().length > 0) {
    const parsed = parseHttpOrigin(originHeader.trim());
    return { origin: parsed, invalid: parsed === null };
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader && refererHeader.trim().length > 0) {
    const parsed = parseHttpOrigin(refererHeader.trim());
    return { origin: parsed, invalid: parsed === null };
  }

  return { origin: null, invalid: false };
}

export function validateMutationRequestOrigin(
  request: Request,
  { allowMissingOrigin = true }: CsrfProtectionOptions = {}
): CsrfValidationResult {
  const source = resolveSourceOrigin(request);
  if (source.invalid) {
    const hasOrigin = request.headers.has("origin");
    return {
      ok: false,
      reason: hasOrigin ? "INVALID_ORIGIN_HEADER" : "INVALID_REFERER_HEADER"
    };
  }

  if (!source.origin) {
    if (allowMissingOrigin) return { ok: true };
    return { ok: false, reason: "REQUEST_ORIGIN_UNAVAILABLE" };
  }

  const requestOrigin = resolveRequestOrigin(request);
  if (!requestOrigin) {
    return { ok: false, reason: "REQUEST_ORIGIN_UNAVAILABLE" };
  }

  const trustedOrigins = new Set<string>([requestOrigin, ...parseTrustedOriginsFromEnv()]);
  if (!trustedOrigins.has(source.origin)) {
    return { ok: false, reason: "ORIGIN_MISMATCH" };
  }

  return { ok: true };
}

export function createCsrfErrorResponse(options: CsrfProtectionOptions = {}): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: "CSRF_FORBIDDEN",
        message: options.errorMessage ?? DEFAULT_ERROR_MESSAGE
      }
    },
    { status: 403 }
  );
}

export function protectMutationRequest(request: Request, options: CsrfProtectionOptions = {}): NextResponse | null {
  const result = validateMutationRequestOrigin(request, options);
  if (result.ok) return null;
  return createCsrfErrorResponse(options);
}
