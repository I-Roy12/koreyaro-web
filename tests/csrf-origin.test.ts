import assert from "node:assert/strict";
import test from "node:test";

const csrfModule = (await import(new URL("../lib/server/csrf.ts", import.meta.url).href)) as typeof import("../lib/server/csrf");
const { createCsrfErrorResponse, validateMutationRequestOrigin } = csrfModule;

test("validateMutationRequestOrigin allows same-origin Origin header", () => {
  const request = new Request("http://localhost/api/projects", {
    method: "POST",
    headers: {
      origin: "http://localhost"
    }
  });

  const result = validateMutationRequestOrigin(request);
  assert.deepEqual(result, { ok: true });
});

test("validateMutationRequestOrigin blocks mismatched Origin header", () => {
  const request = new Request("http://localhost/api/projects", {
    method: "POST",
    headers: {
      origin: "https://evil.example"
    }
  });

  const result = validateMutationRequestOrigin(request);
  assert.deepEqual(result, { ok: false, reason: "ORIGIN_MISMATCH" });
});

test("validateMutationRequestOrigin allows missing origin/referer by default", () => {
  const request = new Request("http://localhost/api/projects", { method: "POST" });
  const result = validateMutationRequestOrigin(request);
  assert.deepEqual(result, { ok: true });
});

test("validateMutationRequestOrigin allows same-origin referer fallback", () => {
  const request = new Request("http://localhost/api/projects", {
    method: "POST",
    headers: {
      referer: "http://localhost/projects/new"
    }
  });

  const result = validateMutationRequestOrigin(request);
  assert.deepEqual(result, { ok: true });
});

test("validateMutationRequestOrigin rejects malformed origin header", () => {
  const request = new Request("http://localhost/api/projects", {
    method: "POST",
    headers: {
      origin: "not a url"
    }
  });

  const result = validateMutationRequestOrigin(request);
  assert.deepEqual(result, { ok: false, reason: "INVALID_ORIGIN_HEADER" });
});

test("validateMutationRequestOrigin respects CSRF_TRUSTED_ORIGINS", () => {
  const previous = process.env.CSRF_TRUSTED_ORIGINS;
  Reflect.set(process.env, "CSRF_TRUSTED_ORIGINS", "https://koreyaro.example");

  try {
    const request = new Request("http://localhost/api/projects", {
      method: "POST",
      headers: {
        origin: "https://koreyaro.example"
      }
    });

    const result = validateMutationRequestOrigin(request);
    assert.deepEqual(result, { ok: true });
  } finally {
    if (previous === undefined) {
      delete process.env.CSRF_TRUSTED_ORIGINS;
    } else {
      Reflect.set(process.env, "CSRF_TRUSTED_ORIGINS", previous);
    }
  }
});

test("createCsrfErrorResponse returns 403 payload", async () => {
  const response = createCsrfErrorResponse();
  assert.equal(response.status, 403);
  const json = (await response.json()) as { error?: { code?: string; message?: string } };
  assert.equal(json.error?.code, "CSRF_FORBIDDEN");
  assert.equal(typeof json.error?.message, "string");
});
