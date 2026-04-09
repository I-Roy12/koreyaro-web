import assert from "node:assert/strict";
import test from "node:test";
import {
  __resetRequestRateLimitForTests,
  checkRequestRateLimit,
  createRateLimitExceededResponse,
  getRequestRateLimitMetrics,
  getRequestIdentity
} from "../lib/server/request-rate-limit";

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/test", { headers });
}

test("getRequestIdentity prefers x-forwarded-for first ip", () => {
  __resetRequestRateLimitForTests();
  const request = makeRequest({ "x-forwarded-for": "203.0.113.10, 198.51.100.7" });
  assert.equal(getRequestIdentity(request), "203.0.113.10");
});

test("checkRequestRateLimit allows up to limit and then blocks", () => {
  __resetRequestRateLimitForTests();
  const request = makeRequest({ "x-real-ip": "198.51.100.1" });

  const first = checkRequestRateLimit({
    namespace: "test:limit",
    request,
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: 1_000
  });
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.remaining, 1);
  }

  const second = checkRequestRateLimit({
    namespace: "test:limit",
    request,
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: 1_001
  });
  assert.equal(second.ok, true);
  if (second.ok) {
    assert.equal(second.remaining, 0);
  }

  const blocked = checkRequestRateLimit({
    namespace: "test:limit",
    request,
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: 1_002
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.limit, 2);
    assert.equal(blocked.remaining, 0);
    assert.equal(blocked.retryAfterSeconds >= 1, true);
  }
});

test("checkRequestRateLimit resets after window", () => {
  __resetRequestRateLimitForTests();
  const request = makeRequest({ "x-real-ip": "198.51.100.2" });

  const blocked = checkRequestRateLimit({
    namespace: "test:window",
    request,
    maxRequests: 1,
    windowMs: 10,
    nowMs: 5
  });
  assert.equal(blocked.ok, true);

  const over = checkRequestRateLimit({
    namespace: "test:window",
    request,
    maxRequests: 1,
    windowMs: 10,
    nowMs: 6
  });
  assert.equal(over.ok, false);

  const reset = checkRequestRateLimit({
    namespace: "test:window",
    request,
    maxRequests: 1,
    windowMs: 10,
    nowMs: 16
  });
  assert.equal(reset.ok, true);
});

test("createRateLimitExceededResponse returns 429 with retry headers", async () => {
  __resetRequestRateLimitForTests();
  const response = createRateLimitExceededResponse({
    result: {
      ok: false,
      limit: 3,
      remaining: 0,
      resetAt: 20_000,
      retryAfterSeconds: 9
    }
  });

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "9");
  assert.equal(response.headers.get("X-RateLimit-Limit"), "3");
  assert.equal(response.headers.get("X-RateLimit-Remaining"), "0");
  assert.equal(response.headers.get("X-RateLimit-Reset-At"), "20000");

  const json = (await response.json()) as { error?: { code?: string } };
  assert.equal(json.error?.code, "RATE_LIMITED");
});

test("getRequestRateLimitMetrics returns totals and namespace stats", () => {
  __resetRequestRateLimitForTests();
  const request = makeRequest({ "x-real-ip": "198.51.100.3" });

  checkRequestRateLimit({
    namespace: "metrics:test",
    request,
    maxRequests: 1,
    windowMs: 10_000,
    nowMs: 1_000
  });
  checkRequestRateLimit({
    namespace: "metrics:test",
    request,
    maxRequests: 1,
    windowMs: 10_000,
    nowMs: 1_001
  });

  const metrics = getRequestRateLimitMetrics();
  assert.equal(metrics.totals.namespaces >= 1, true);
  assert.equal(metrics.totals.allowed >= 1, true);
  assert.equal(metrics.totals.blocked >= 1, true);

  const target = metrics.namespaces.find((entry) => entry.namespace === "metrics:test");
  assert.equal(Boolean(target), true);
  assert.equal((target?.allowed ?? 0) >= 1, true);
  assert.equal((target?.blocked ?? 0) >= 1, true);
});

test("getRequestRateLimitMetrics prioritizes namespaces with recent blocked events", () => {
  __resetRequestRateLimitForTests();
  const oldRequest = makeRequest({ "x-real-ip": "198.51.100.31" });
  const recentRequest = makeRequest({ "x-real-ip": "198.51.100.32" });

  // Produce old blocked events for "metrics:old"
  checkRequestRateLimit({
    namespace: "metrics:old",
    request: oldRequest,
    maxRequests: 1,
    windowMs: 60_000,
    nowMs: 1_000
  });
  checkRequestRateLimit({
    namespace: "metrics:old",
    request: oldRequest,
    maxRequests: 1,
    windowMs: 60_000,
    nowMs: 1_001
  });

  // Create a newer blocked event for "metrics:recent"
  checkRequestRateLimit({
    namespace: "metrics:recent",
    request: recentRequest,
    maxRequests: 1,
    windowMs: 60_000,
    nowMs: Date.now()
  });
  checkRequestRateLimit({
    namespace: "metrics:recent",
    request: recentRequest,
    maxRequests: 1,
    windowMs: 60_000,
    nowMs: Date.now()
  });

  const metrics = getRequestRateLimitMetrics();
  const oldIndex = metrics.namespaces.findIndex((entry) => entry.namespace === "metrics:old");
  const recentIndex = metrics.namespaces.findIndex((entry) => entry.namespace === "metrics:recent");

  assert.equal(oldIndex >= 0, true);
  assert.equal(recentIndex >= 0, true);
  assert.equal(recentIndex < oldIndex, true);
  const recentEntry = metrics.namespaces[recentIndex];
  assert.equal((recentEntry?.recentBlocked ?? 0) >= 1, true);
});
