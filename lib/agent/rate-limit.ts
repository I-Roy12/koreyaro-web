type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 30;

export function checkAgentRateLimit(clientId: string):
  | { ok: true; remaining: number; resetAt: number }
  | { ok: false; retryAfterSeconds: number; resetAt: number } {
  const now = Date.now();
  const current = buckets.get(clientId);

  if (!current || now > current.resetAt) {
    const resetAt = now + WINDOW_MS;
    buckets.set(clientId, { count: 1, resetAt });
    return { ok: true, remaining: MAX_REQUESTS_PER_WINDOW - 1, resetAt };
  }

  if (current.count >= MAX_REQUESTS_PER_WINDOW) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      resetAt: current.resetAt
    };
  }

  current.count += 1;
  return { ok: true, remaining: MAX_REQUESTS_PER_WINDOW - current.count, resetAt: current.resetAt };
}
