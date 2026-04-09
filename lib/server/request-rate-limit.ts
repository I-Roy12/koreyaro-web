import { NextResponse } from "next/server";

type Bucket = {
  count: number;
  resetAt: number;
};

type NamespaceStats = {
  allowed: number;
  blocked: number;
  lastSeenAt: number;
  lastBlockedAt: number | null;
};

type BlockedEvent = {
  namespace: string;
  at: number;
};

type CheckRequestRateLimitOptions = {
  namespace: string;
  request: Request;
  maxRequests: number;
  windowMs: number;
  identityKey?: string;
  nowMs?: number;
};

type RateLimitOk = {
  ok: true;
  remaining: number;
  limit: number;
  resetAt: number;
};

type RateLimitBlocked = {
  ok: false;
  remaining: 0;
  limit: number;
  resetAt: number;
  retryAfterSeconds: number;
};

const buckets = new Map<string, Bucket>();
const namespaceStats = new Map<string, NamespaceStats>();
const blockedEvents: BlockedEvent[] = [];
const BLOCKED_EVENT_RETENTION_MS = 60 * 60 * 1000;
const MAX_BLOCKED_EVENTS = 5_000;

function parseForwardedFor(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  if (!first) return null;
  return first;
}

function sanitizeIdentity(value: string): string {
  return value.trim().slice(0, 200) || "unknown";
}

export function getRequestIdentity(request: Request): string {
  const forwardedFor = parseForwardedFor(request.headers.get("x-forwarded-for"));
  const realIp = request.headers.get("x-real-ip");
  const cfIp = request.headers.get("cf-connecting-ip");
  const fallback = "unknown";
  return sanitizeIdentity(cfIp ?? realIp ?? forwardedFor ?? fallback);
}

function maybePruneExpiredBuckets(now: number): void {
  if (buckets.size < 10_000) return;
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt < now) {
      buckets.delete(key);
    }
  }
}

function updateNamespaceStats(namespace: string, now: number, blocked: boolean): void {
  const current = namespaceStats.get(namespace) ?? {
    allowed: 0,
    blocked: 0,
    lastSeenAt: now,
    lastBlockedAt: null
  };

  current.lastSeenAt = now;
  if (blocked) {
    current.blocked += 1;
    current.lastBlockedAt = now;
  } else {
    current.allowed += 1;
  }

  namespaceStats.set(namespace, current);
}

function pruneBlockedEvents(now: number): void {
  while (blockedEvents.length > 0) {
    const first = blockedEvents[0];
    if (!first) break;
    if (now - first.at <= BLOCKED_EVENT_RETENTION_MS) break;
    blockedEvents.shift();
  }

  while (blockedEvents.length > MAX_BLOCKED_EVENTS) {
    blockedEvents.shift();
  }
}

function recordBlockedEvent(namespace: string, now: number): void {
  blockedEvents.push({ namespace, at: now });
  pruneBlockedEvents(now);
}

export function checkRequestRateLimit(options: CheckRequestRateLimitOptions): RateLimitOk | RateLimitBlocked {
  const now = options.nowMs ?? Date.now();
  maybePruneExpiredBuckets(now);

  const identity = sanitizeIdentity(options.identityKey ?? getRequestIdentity(options.request));
  const key = `${options.namespace}:${identity}`;

  const current = buckets.get(key);
  if (!current || now > current.resetAt) {
    const resetAt = now + options.windowMs;
    buckets.set(key, { count: 1, resetAt });
    updateNamespaceStats(options.namespace, now, false);
    return {
      ok: true,
      remaining: Math.max(0, options.maxRequests - 1),
      limit: options.maxRequests,
      resetAt
    };
  }

  if (current.count >= options.maxRequests) {
    updateNamespaceStats(options.namespace, now, true);
    recordBlockedEvent(options.namespace, now);
    return {
      ok: false,
      remaining: 0,
      limit: options.maxRequests,
      resetAt: current.resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    };
  }

  current.count += 1;
  updateNamespaceStats(options.namespace, now, false);
  return {
    ok: true,
    remaining: Math.max(0, options.maxRequests - current.count),
    limit: options.maxRequests,
    resetAt: current.resetAt
  };
}

export function createRateLimitExceededResponse(input: {
  result: RateLimitBlocked;
  code?: string;
  message?: string;
}) {
  return NextResponse.json(
    {
      error: {
        code: input.code ?? "RATE_LIMITED",
        message: input.message ?? `Rate limit exceeded. Retry after ${input.result.retryAfterSeconds} seconds`
      }
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(input.result.retryAfterSeconds),
        "X-RateLimit-Limit": String(input.result.limit),
        "X-RateLimit-Remaining": String(input.result.remaining),
        "X-RateLimit-Reset-At": String(input.result.resetAt)
      }
    }
  );
}

export function getRequestRateLimitMetrics(): {
  totals: {
    allowed: number;
    blocked: number;
    namespaces: number;
  };
  recent: {
    windowSeconds: number;
    blockedTotal: number;
    namespaces: Array<{
      namespace: string;
      blocked: number;
    }>;
  };
  namespaces: Array<{
    namespace: string;
    allowed: number;
    blocked: number;
    recentBlocked: number;
    lastSeenAt: string;
    lastBlockedAt: string | null;
  }>;
} {
  const now = Date.now();
  const recentWindowMs = 5 * 60 * 1000;
  const recentWindowStart = now - recentWindowMs;
  pruneBlockedEvents(now);

  const recentBlockedByNamespace = new Map<string, number>();
  let recentBlockedTotal = 0;
  for (let index = blockedEvents.length - 1; index >= 0; index -= 1) {
    const event = blockedEvents[index];
    if (!event) continue;
    if (event.at < recentWindowStart) break;
    recentBlockedTotal += 1;
    recentBlockedByNamespace.set(event.namespace, (recentBlockedByNamespace.get(event.namespace) ?? 0) + 1);
  }

  const recentNamespaces = Array.from(recentBlockedByNamespace.entries())
    .map(([namespace, blocked]) => ({ namespace, blocked }))
    .sort((a, b) => b.blocked - a.blocked || a.namespace.localeCompare(b.namespace))
    .slice(0, 10);

  const namespaces = Array.from(namespaceStats.entries())
    .map(([namespace, stats]) => ({
      namespace,
      allowed: stats.allowed,
      blocked: stats.blocked,
      recentBlocked: recentBlockedByNamespace.get(namespace) ?? 0,
      lastSeenAt: new Date(stats.lastSeenAt).toISOString(),
      lastBlockedAt: stats.lastBlockedAt ? new Date(stats.lastBlockedAt).toISOString() : null
    }))
    .sort(
      (a, b) =>
        b.recentBlocked - a.recentBlocked ||
        b.blocked - a.blocked ||
        b.allowed - a.allowed ||
        a.namespace.localeCompare(b.namespace)
    );

  const totals = namespaces.reduce(
    (acc, entry) => {
      acc.allowed += entry.allowed;
      acc.blocked += entry.blocked;
      return acc;
    },
    { allowed: 0, blocked: 0, namespaces: namespaces.length }
  );

  return {
    totals,
    recent: {
      windowSeconds: Math.floor(recentWindowMs / 1000),
      blockedTotal: recentBlockedTotal,
      namespaces: recentNamespaces
    },
    namespaces
  };
}

export function __resetRequestRateLimitForTests(): void {
  buckets.clear();
  namespaceStats.clear();
  blockedEvents.length = 0;
}
