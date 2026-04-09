import assert from "node:assert/strict";
import test from "node:test";

const healthRoute = (await import(new URL("../app/api/health/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
};
const requestRateLimitModule = (await import(
  new URL("../lib/server/request-rate-limit.ts", import.meta.url).href
)) as typeof import("../lib/server/request-rate-limit");

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = [
  "NODE_ENV",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "APP_BASE_URL",
  "SESSION_SECRET",
  "HEALTH_RATE_LIMIT_BLOCKED_DEGRADED_THRESHOLD",
  "HEALTH_RATE_LIMIT_NAMESPACES_LIMIT",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPPORT_EMAIL",
  "NEXT_PUBLIC_TERMS_URL",
  "NEXT_PUBLIC_PRIVACY_URL"
] as const;

function runWithEnv(overrides: Partial<EnvSnapshot>, run: () => Promise<void> | void): Promise<void> | void {
  const env = process.env as Record<string, string | undefined>;
  const before: EnvSnapshot = {};
  for (const key of ENV_KEYS) {
    before[key] = env[key];
  }

  const restore = () => {
    for (const key of ENV_KEYS) {
      const value = before[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
  };

  try {
    for (const key of ENV_KEYS) {
      const value = overrides[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
    const result = run();
    if (result && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).finally(restore);
    }
    restore();
  } catch (error) {
    restore();
    throw error;
  }
}

function assertNoStore(response: Response): void {
  const cacheControl = response.headers.get("cache-control") ?? "";
  assert.match(cacheControl, /no-store/i);
}

test("health route returns minimal no-store payload", async () => {
  requestRateLimitModule.__resetRequestRateLimitForTests();
  await runWithEnv({ NODE_ENV: "development" }, async () => {
    const response = await healthRoute.GET(new Request("http://localhost/api/health"));
    assert.equal(response.status, 200);
    assertNoStore(response);

    const json = (await response.json()) as {
      health: Record<string, unknown>;
    };
    assert.equal(typeof json.health.timestamp, "string");
    assert.equal(typeof json.health.status, "string");
    assert.equal(Array.isArray(json.health.reasons), true);
    assert.equal(typeof json.health.mode, "string");
    assert.equal(typeof json.health.launchReady, "boolean");
    assert.equal(typeof json.health.requiredRemaining, "number");
    assert.equal(typeof json.health.rateLimit, "object");
    assert.equal(json.health.rateLimit !== null, true);
    assert.equal(typeof (json.health.rateLimit as { totals?: unknown }).totals, "object");
    assert.equal(typeof (json.health.rateLimit as { recent?: unknown }).recent, "object");
    assert.equal(typeof (json.health.rateLimit as { namespacesLimit?: unknown }).namespacesLimit, "number");
    assert.equal(typeof (json.health.rateLimit as { namespacesTruncated?: unknown }).namespacesTruncated, "boolean");
    assert.equal("sections" in json.health, false);
  });
});

test("health route marks degraded in production when launch is not ready", async () => {
  requestRateLimitModule.__resetRequestRateLimitForTests();
  await runWithEnv({ NODE_ENV: "production" }, async () => {
    const response = await healthRoute.GET(new Request("http://localhost/api/health"));
    assert.equal(response.status, 200);

    const json = (await response.json()) as {
      health: {
        status: string;
        reasons: string[];
        mode: string;
        launchReady: boolean;
      };
    };
    assert.equal(json.health.mode, "production");
    assert.equal(json.health.status, "degraded");
    assert.equal(json.health.reasons.includes("launch_not_ready"), true);
    assert.equal(json.health.launchReady, false);
  });
});

test("health route marks ok in production when launch is ready", async () => {
  requestRateLimitModule.__resetRequestRateLimitForTests();
  await runWithEnv(
    {
      NODE_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_x",
      STRIPE_WEBHOOK_SECRET: "whsec_live_x",
      NEXT_PUBLIC_APP_URL: "https://koreyaro.app",
      SESSION_SECRET: "session-secret-production-value",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      SUPPORT_EMAIL: "support@koreyaro.app"
    },
    async () => {
      const response = await healthRoute.GET(new Request("http://localhost/api/health"));
      assert.equal(response.status, 200);

      const json = (await response.json()) as {
        health: {
          status: string;
          reasons: string[];
          launchReady: boolean;
          requiredRemaining: number;
        };
      };
      assert.equal(json.health.status, "ok");
      assert.deepEqual(json.health.reasons, []);
      assert.equal(json.health.launchReady, true);
      assert.equal(json.health.requiredRemaining, 0);
    }
  );
});

test("health route marks degraded when recent rate-limit blocks exceed threshold in production", async () => {
  requestRateLimitModule.__resetRequestRateLimitForTests();

  const spamRequest = new Request("http://localhost/api/auth/login", {
    headers: { "x-real-ip": "203.0.113.99" }
  });

  requestRateLimitModule.checkRequestRateLimit({
    namespace: "auth:login",
    request: spamRequest,
    maxRequests: 1,
    windowMs: 60_000
  });
  requestRateLimitModule.checkRequestRateLimit({
    namespace: "auth:login",
    request: spamRequest,
    maxRequests: 1,
    windowMs: 60_000
  });

  await runWithEnv(
    {
      NODE_ENV: "production",
      HEALTH_RATE_LIMIT_BLOCKED_DEGRADED_THRESHOLD: "1",
      STRIPE_SECRET_KEY: "sk_live_x",
      STRIPE_WEBHOOK_SECRET: "whsec_live_x",
      NEXT_PUBLIC_APP_URL: "https://koreyaro.app",
      SESSION_SECRET: "session-secret-production-value",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      SUPPORT_EMAIL: "support@koreyaro.app"
    },
    async () => {
      const response = await healthRoute.GET(new Request("http://localhost/api/health"));
      assert.equal(response.status, 200);
      const json = (await response.json()) as {
        health: {
          status: string;
          reasons: string[];
          rateLimit: {
            blockedDegradedThreshold: number;
            recent: { blockedTotal: number };
          };
        };
      };

      assert.equal(json.health.status, "degraded");
      assert.equal(json.health.reasons.includes("rate_limit_spike"), true);
      assert.equal(json.health.rateLimit.blockedDegradedThreshold, 1);
      assert.equal(json.health.rateLimit.recent.blockedTotal >= 1, true);
    }
  );
});

test("health route includes both degraded reasons when launch is not ready and rate-limit spikes", async () => {
  requestRateLimitModule.__resetRequestRateLimitForTests();

  const spamRequest = new Request("http://localhost/api/auth/login", {
    headers: { "x-real-ip": "203.0.113.100" }
  });
  requestRateLimitModule.checkRequestRateLimit({
    namespace: "auth:login",
    request: spamRequest,
    maxRequests: 1,
    windowMs: 60_000
  });
  requestRateLimitModule.checkRequestRateLimit({
    namespace: "auth:login",
    request: spamRequest,
    maxRequests: 1,
    windowMs: 60_000
  });

  await runWithEnv(
    {
      NODE_ENV: "production",
      HEALTH_RATE_LIMIT_BLOCKED_DEGRADED_THRESHOLD: "1"
    },
    async () => {
      const response = await healthRoute.GET(new Request("http://localhost/api/health"));
      assert.equal(response.status, 200);
      const json = (await response.json()) as {
        health: { reasons: string[]; status: string };
      };

      assert.equal(json.health.status, "degraded");
      assert.equal(json.health.reasons.includes("launch_not_ready"), true);
      assert.equal(json.health.reasons.includes("rate_limit_spike"), true);
    }
  );
});

test("health route limits returned namespaces by HEALTH_RATE_LIMIT_NAMESPACES_LIMIT", async () => {
  requestRateLimitModule.__resetRequestRateLimitForTests();

  const requestA = new Request("http://localhost/api/a", { headers: { "x-real-ip": "198.51.100.11" } });
  const requestB = new Request("http://localhost/api/b", { headers: { "x-real-ip": "198.51.100.12" } });
  const requestC = new Request("http://localhost/api/c", { headers: { "x-real-ip": "198.51.100.13" } });

  requestRateLimitModule.checkRequestRateLimit({ namespace: "ns:a", request: requestA, maxRequests: 10, windowMs: 60_000 });
  requestRateLimitModule.checkRequestRateLimit({ namespace: "ns:b", request: requestB, maxRequests: 10, windowMs: 60_000 });
  requestRateLimitModule.checkRequestRateLimit({ namespace: "ns:c", request: requestC, maxRequests: 10, windowMs: 60_000 });

  await runWithEnv(
    {
      NODE_ENV: "development",
      HEALTH_RATE_LIMIT_NAMESPACES_LIMIT: "2"
    },
    async () => {
      const response = await healthRoute.GET(new Request("http://localhost/api/health"));
      assert.equal(response.status, 200);

      const json = (await response.json()) as {
        health: {
          rateLimit: {
            namespacesLimit: number;
            namespacesTruncated: boolean;
            namespaces: Array<{ namespace: string }>;
          };
        };
      };

      assert.equal(json.health.rateLimit.namespacesLimit, 2);
      assert.equal(json.health.rateLimit.namespaces.length, 2);
      assert.equal(json.health.rateLimit.namespacesTruncated, true);
    }
  );
});
