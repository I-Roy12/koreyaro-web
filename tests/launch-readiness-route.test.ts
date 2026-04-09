import assert from "node:assert/strict";
import test from "node:test";

const launchReadinessRoute = (await import(new URL("../app/api/launch/readiness/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
};

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = [
  "NODE_ENV",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "APP_BASE_URL",
  "SESSION_SECRET",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY"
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

test("launch readiness route redacts details in production for unauthenticated request", async () => {
  await runWithEnv(
    {
      NODE_ENV: "production"
    },
    async () => {
      const response = await launchReadinessRoute.GET(new Request("http://localhost/api/launch/readiness"));
      assert.equal(response.status, 200);
      assertNoStore(response);

      const json = (await response.json()) as {
        launch: Record<string, unknown>;
      };

      assert.equal(json.launch.redacted, true);
      assert.equal(Array.isArray(json.launch.sections), true);
      const sections = json.launch.sections as Array<Record<string, unknown>>;
      assert.equal(sections.length > 0, true);
      assert.equal("items" in sections[0], false);
    }
  );
});

test("launch readiness route includes item details outside production", async () => {
  await runWithEnv(
    {
      NODE_ENV: "development"
    },
    async () => {
      const response = await launchReadinessRoute.GET(new Request("http://localhost/api/launch/readiness"));
      assert.equal(response.status, 200);
      assertNoStore(response);

      const json = (await response.json()) as {
        launch: {
          redacted?: boolean;
          sections?: Array<{ items?: unknown[] }>;
        };
      };

      assert.equal(json.launch.redacted, false);
      assert.equal(Array.isArray(json.launch.sections), true);
      assert.equal(Array.isArray(json.launch.sections?.[0]?.items), true);
    }
  );
});
