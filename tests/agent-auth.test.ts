import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import type { AgentAuthResult } from "../lib/agent/auth";

const { authenticateAgentRequest } = (await import(new URL("../lib/agent/auth.ts", import.meta.url).href)) as {
  authenticateAgentRequest: (request: Request, rawBody: string) => AgentAuthResult;
};

type EnvPatch = Record<string, string | undefined>;

async function withEnv(patch: EnvPatch, run: () => Promise<void> | void): Promise<void> {
  const previous: EnvPatch = {};
  for (const [key, value] of Object.entries(patch)) {
    previous[key] = process.env[key];
    if (value === undefined) {
      delete process.env[key];
      continue;
    }
    process.env[key] = value;
  }

  try {
    await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function buildRequest(rawBody: string, headers: Record<string, string>): Request {
  return new Request("http://localhost:3000/api/agent", {
    method: "POST",
    headers,
    body: rawBody
  });
}

function hmacSignature(secret: string, timestamp: string, nonce: string, rawBody: string): string {
  return `v1=${createHmac("sha256", secret).update(`${timestamp}.${nonce}.${rawBody}`).digest("hex")}`;
}

test("returns 500 when no auth method is configured", async () => {
  await withEnv(
    {
      NODE_ENV: "test",
      AGENT_API_KEY: undefined,
      AGENT_API_SECRET: undefined
    },
    () => {
      const rawBody = JSON.stringify({ action: "project.search" });
      const result = authenticateAgentRequest(buildRequest(rawBody, {}), rawBody);
      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.equal(result.status, 500);
      assert.equal(result.code, "AGENT_AUTH_NOT_CONFIGURED");
    }
  );
});

test("accepts bearer api key with valid client id", async () => {
  await withEnv(
    {
      NODE_ENV: "test",
      AGENT_API_KEY: "test-agent-api-key-123456",
      AGENT_API_SECRET: undefined
    },
    () => {
      const rawBody = JSON.stringify({ action: "project.search" });
      const result = authenticateAgentRequest(
        buildRequest(rawBody, {
          authorization: "Bearer test-agent-api-key-123456",
          "x-agent-client-id": "client-123"
        }),
        rawBody
      );

      assert.equal(result.ok, true);
      if (!result.ok) return;
      assert.equal(result.mode, "api_key");
      assert.equal(result.clientId, "client-123");
    }
  );
});

test("rejects missing client id in production", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      AGENT_API_KEY: "test-agent-api-key-123456",
      AGENT_API_SECRET: undefined
    },
    () => {
      const rawBody = JSON.stringify({ action: "project.search" });
      const result = authenticateAgentRequest(
        buildRequest(rawBody, {
          authorization: "Bearer test-agent-api-key-123456"
        }),
        rawBody
      );

      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.equal(result.status, 401);
      assert.equal(result.code, "CLIENT_ID_REQUIRED");
    }
  );
});

test("accepts valid hmac signature", async () => {
  await withEnv(
    {
      NODE_ENV: "test",
      AGENT_API_KEY: undefined,
      AGENT_API_SECRET: "test-agent-api-secret-abcdef"
    },
    () => {
      const rawBody = JSON.stringify({ action: "project.search", payload: { query: "hello" } });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const nonce = "nonce-12345678";
      const signature = hmacSignature("test-agent-api-secret-abcdef", timestamp, nonce, rawBody);

      const result = authenticateAgentRequest(
        buildRequest(rawBody, {
          "x-agent-client-id": "hmac-client-1",
          "x-agent-timestamp": timestamp,
          "x-agent-nonce": nonce,
          "x-agent-signature": signature
        }),
        rawBody
      );

      assert.equal(result.ok, true);
      if (!result.ok) return;
      assert.equal(result.mode, "hmac");
      assert.equal(result.clientId, "hmac-client-1");
      assert.equal(result.nonce, nonce);
    }
  );
});

test("rejects malformed signature format before comparison", async () => {
  await withEnv(
    {
      NODE_ENV: "test",
      AGENT_API_KEY: undefined,
      AGENT_API_SECRET: "test-agent-api-secret-abcdef"
    },
    () => {
      const rawBody = JSON.stringify({ action: "project.search", payload: { query: "hello" } });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const result = authenticateAgentRequest(
        buildRequest(rawBody, {
          "x-agent-client-id": "hmac-client-1",
          "x-agent-timestamp": timestamp,
          "x-agent-nonce": "nonce-12345678",
          "x-agent-signature": "v1=short"
        }),
        rawBody
      );

      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.equal(result.status, 401);
      assert.equal(result.code, "INVALID_SIGNATURE");
    }
  );
});

test("rejects ambiguous authentication headers", async () => {
  await withEnv(
    {
      NODE_ENV: "test",
      AGENT_API_KEY: "test-agent-api-key-123456",
      AGENT_API_SECRET: "test-agent-api-secret-abcdef"
    },
    () => {
      const rawBody = JSON.stringify({ action: "project.search", payload: { query: "hello" } });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const nonce = "nonce-12345678";
      const signature = hmacSignature("test-agent-api-secret-abcdef", timestamp, nonce, rawBody);

      const result = authenticateAgentRequest(
        buildRequest(rawBody, {
          authorization: "Bearer test-agent-api-key-123456",
          "x-agent-client-id": "multi-auth-client",
          "x-agent-timestamp": timestamp,
          "x-agent-nonce": nonce,
          "x-agent-signature": signature
        }),
        rawBody
      );

      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.equal(result.status, 400);
      assert.equal(result.code, "AMBIGUOUS_AUTH");
    }
  );
});
