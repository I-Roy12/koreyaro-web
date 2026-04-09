export type PaymentAppUrlSource = "NEXT_PUBLIC_APP_URL" | "APP_BASE_URL" | null;

export type PaymentAppUrlIssue =
  | "MISSING"
  | "MALFORMED"
  | "WILDCARD_HOST"
  | "LOCALHOST_IN_PRODUCTION"
  | "NON_HTTPS_IN_PRODUCTION";

export type PaymentAppUrlReadiness = {
  source: PaymentAppUrlSource;
  value: string | null;
  issue: PaymentAppUrlIssue | null;
};

const LOCALHOST_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const WILDCARD_HOSTS = new Set(["0.0.0.0", "::", "[::]"]);

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

function parseHttpUrl(value: string): URL | null {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

function toSafeOrigin(value: string): string | null {
  const parsed = parseHttpUrl(value);
  if (!parsed) return null;

  const hostname = normalizeHostname(parsed.hostname);
  if (WILDCARD_HOSTS.has(hostname)) return null;

  return parsed.origin.replace(/\/+$/, "");
}

function resolveConfiguredAppUrl(): { source: PaymentAppUrlSource; value: string | null } {
  const nextPublic = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (nextPublic) {
    return { source: "NEXT_PUBLIC_APP_URL", value: nextPublic };
  }

  const appBase = process.env.APP_BASE_URL?.trim();
  if (appBase) {
    return { source: "APP_BASE_URL", value: appBase };
  }

  return { source: null, value: null };
}

function getRequestOrigin(request: Request): string | null {
  const directOrigin = toSafeOrigin(request.url);
  if (directOrigin) return directOrigin;

  const forwardedProtoRaw = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const forwardedProto = forwardedProtoRaw === "https" ? "https" : "http";

  const hostCandidates = [request.headers.get("x-forwarded-host"), request.headers.get("host")];
  for (const rawHost of hostCandidates) {
    if (!rawHost) continue;
    const host = rawHost.split(",")[0]?.trim();
    if (!host) continue;

    const hostOrigin = toSafeOrigin(`${forwardedProto}://${host}`);
    if (hostOrigin) return hostOrigin;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    const headerOrigin = toSafeOrigin(originHeader);
    if (headerOrigin) return headerOrigin;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    const refererOrigin = toSafeOrigin(refererHeader);
    if (refererOrigin) return refererOrigin;
  }

  return null;
}

export function getPaymentAppUrlReadiness(mode: string = process.env.NODE_ENV ?? "development"): PaymentAppUrlReadiness {
  const configured = resolveConfiguredAppUrl();

  if (!configured.value) {
    return { source: configured.source, value: null, issue: "MISSING" };
  }

  const parsed = parseHttpUrl(configured.value);
  if (!parsed) {
    return { source: configured.source, value: configured.value, issue: "MALFORMED" };
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (WILDCARD_HOSTS.has(hostname)) {
    return { source: configured.source, value: configured.value, issue: "WILDCARD_HOST" };
  }

  if (mode === "production") {
    if (LOCALHOST_HOSTS.has(hostname)) {
      return { source: configured.source, value: configured.value, issue: "LOCALHOST_IN_PRODUCTION" };
    }
    if (parsed.protocol !== "https:") {
      return { source: configured.source, value: configured.value, issue: "NON_HTTPS_IN_PRODUCTION" };
    }
  }

  return { source: configured.source, value: configured.value, issue: null };
}

export function resolvePaymentAppOrigin(request: Request): string {
  const configured = resolveConfiguredAppUrl();
  if (configured.value) {
    const parsedConfigured = parseHttpUrl(configured.value);
    if (parsedConfigured) {
      const configuredHost = normalizeHostname(parsedConfigured.hostname);
      const configuredOrigin = parsedConfigured.origin.replace(/\/+$/, "");
      if (!WILDCARD_HOSTS.has(configuredHost)) {
        const requestOrigin = getRequestOrigin(request);
        if (requestOrigin) {
          const requestParsed = parseHttpUrl(requestOrigin);
          if (requestParsed) {
            const requestHost = normalizeHostname(requestParsed.hostname);
            const shouldPreferRequestOrigin = LOCALHOST_HOSTS.has(configuredHost) && !LOCALHOST_HOSTS.has(requestHost);
            if (shouldPreferRequestOrigin) {
              return requestOrigin;
            }
          }
        }
        return configuredOrigin;
      }
    }
  }

  const requestOrigin = getRequestOrigin(request);
  if (requestOrigin) return requestOrigin;

  throw new Error("Unable to resolve app origin. Set NEXT_PUBLIC_APP_URL.");
}
