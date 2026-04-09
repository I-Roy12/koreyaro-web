import assert from "node:assert/strict";
import test from "node:test";
import { apiErrorResponse, createInternalErrorResponse } from "../lib/server/api-error";

test("apiErrorResponse includes requestId/errorId in body and headers", async () => {
  const request = new Request("http://localhost/api/test?q=1", {
    method: "POST",
    headers: {
      "x-request-id": "req-test-123"
    }
  });

  const response = apiErrorResponse({
    status: 400,
    code: "BAD_REQUEST",
    message: "bad request",
    route: "/api/test",
    request
  });

  assert.equal(response.status, 400);
  assert.equal(response.headers.get("X-Request-Id"), "req-test-123");
  assert.equal(typeof response.headers.get("X-Error-Id"), "string");
  assert.equal((response.headers.get("X-Error-Id") ?? "").length > 0, true);

  const json = (await response.json()) as {
    error?: {
      code?: string;
      message?: string;
      errorId?: string;
      requestId?: string;
    };
  };
  assert.equal(json.error?.code, "BAD_REQUEST");
  assert.equal(json.error?.message, "bad request");
  assert.equal(json.error?.requestId, "req-test-123");
  assert.equal(typeof json.error?.errorId, "string");
});

test("createInternalErrorResponse generates requestId when missing and preserves no-store", async () => {
  const request = new Request("http://localhost/api/internal", { method: "GET" });

  const response = createInternalErrorResponse({
    route: "/api/internal",
    request,
    error: new Error("boom"),
    noStore: true
  });

  assert.equal(response.status, 500);
  assert.equal(typeof response.headers.get("X-Request-Id"), "string");
  assert.equal((response.headers.get("X-Request-Id") ?? "").length > 0, true);
  assert.equal(typeof response.headers.get("X-Error-Id"), "string");
  assert.equal((response.headers.get("X-Error-Id") ?? "").length > 0, true);
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0, must-revalidate");
  assert.equal(response.headers.get("Pragma"), "no-cache");
  assert.equal(response.headers.get("Expires"), "0");

  const json = (await response.json()) as {
    error?: {
      code?: string;
      requestId?: string;
      errorId?: string;
    };
  };
  assert.equal(json.error?.code, "INTERNAL_ERROR");
  assert.equal(typeof json.error?.requestId, "string");
  assert.equal(typeof json.error?.errorId, "string");
});
