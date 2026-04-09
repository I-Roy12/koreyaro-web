import assert from "node:assert/strict";
import test from "node:test";
import type { PublicUser } from "../lib/auth/store";

Reflect.set(process.env, "NODE_ENV", "test");

const moderationReportsRoute = (await import(new URL("../app/api/moderation/reports/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const moderationBlocksRoute = (await import(new URL("../app/api/moderation/blocks/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
  POST: (request: Request) => Promise<Response>;
};

const moderationBlockItemRoute = (await import(
  new URL("../app/api/moderation/blocks/[userId]/route.ts", import.meta.url).href
)) as {
  DELETE: (request: Request, context: { params: Promise<{ userId: string }> }) => Promise<Response>;
};

const moderationQueueRoute = (await import(new URL("../app/api/moderation/queue/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
};

const moderationReportItemRoute = (await import(
  new URL("../app/api/moderation/reports/[id]/route.ts", import.meta.url).href
)) as {
  PATCH: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

type GlobalWithModerationState = typeof globalThis & {
  __koreyaroTestAuthUser?: PublicUser | null;
  __koreyaroModerationStore?: unknown;
};

const globalWithModerationState = globalThis as GlobalWithModerationState;

const testUser: PublicUser = {
  id: "00000000-0000-4000-8000-00000000f201",
  name: "Moderation Tester",
  email: "moderation-tester@koreyaro.test",
  createdAt: "2026-03-05T00:00:00.000Z"
};

function setAuthUser(user: PublicUser | null): void {
  globalWithModerationState.__koreyaroTestAuthUser = user;
}

function resetModerationState(): void {
  delete globalWithModerationState.__koreyaroTestAuthUser;
  delete globalWithModerationState.__koreyaroModerationStore;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

test.beforeEach(() => {
  resetModerationState();
  setAuthUser(testUser);
  delete process.env.ADMIN_EMAILS;
  delete process.env.ADMIN_USER_IDS;
});

test.after(() => {
  resetModerationState();
  delete process.env.ADMIN_EMAILS;
  delete process.env.ADMIN_USER_IDS;
});

test("report route creates moderation report", async () => {
  const response = await moderationReportsRoute.POST(
    new Request("http://localhost/api/moderation/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetType: "project",
        targetId: "project-123",
        reason: "不適切な投稿",
        details: "同内容の連続投稿"
      })
    })
  );

  assert.equal(response.status, 201);
  const json = await readJson<{ report?: { targetType?: string; targetId?: string } }>(response);
  assert.equal(json.report?.targetType, "project");
  assert.equal(json.report?.targetId, "project-123");
});

test("report route rejects cross-site origin", async () => {
  const response = await moderationReportsRoute.POST(
    new Request("http://localhost/api/moderation/reports", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example"
      },
      body: JSON.stringify({
        targetType: "user",
        targetId: "user-123",
        reason: "spam"
      })
    })
  );

  assert.equal(response.status, 403);
  const json = await readJson<{ error?: { code?: string } }>(response);
  assert.equal(json.error?.code, "CSRF_FORBIDDEN");
});

test("block route supports create/list/delete flow", async () => {
  const create = await moderationBlocksRoute.POST(
    new Request("http://localhost/api/moderation/blocks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "user-block-1" })
    })
  );
  assert.equal(create.status, 201);

  const list = await moderationBlocksRoute.GET(new Request("http://localhost/api/moderation/blocks"));
  assert.equal(list.status, 200);
  const listJson = await readJson<{ items?: Array<{ blockedUserId?: string }> }>(list);
  assert.equal(listJson.items?.some((item) => item.blockedUserId === "user-block-1"), true);

  const deleteResponse = await moderationBlockItemRoute.DELETE(
    new Request("http://localhost/api/moderation/blocks/user-block-1", { method: "DELETE" }),
    { params: Promise.resolve({ userId: "user-block-1" }) }
  );
  assert.equal(deleteResponse.status, 200);
});

test("block route rejects self-block", async () => {
  const response = await moderationBlocksRoute.POST(
    new Request("http://localhost/api/moderation/blocks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: testUser.id })
    })
  );
  assert.equal(response.status, 400);
});

test("moderation queue is admin-only", async () => {
  const queueForbidden = await moderationQueueRoute.GET(new Request("http://localhost/api/moderation/queue"));
  assert.equal(queueForbidden.status, 403);

  Reflect.set(process.env, "ADMIN_EMAILS", testUser.email);
  const queueAllowed = await moderationQueueRoute.GET(new Request("http://localhost/api/moderation/queue"));
  assert.equal(queueAllowed.status, 200);
  const json = await readJson<{ items?: unknown[] }>(queueAllowed);
  assert.equal(Array.isArray(json.items), true);
});

test("moderation admin can update report status", async () => {
  const createResponse = await moderationReportsRoute.POST(
    new Request("http://localhost/api/moderation/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetType: "project",
        targetId: "project-status-1",
        reason: "status update test"
      })
    })
  );
  assert.equal(createResponse.status, 201);
  const created = await readJson<{ report?: { id?: string } }>(createResponse);
  const reportId = created.report?.id;
  assert.ok(reportId);

  const nonAdminPatch = await moderationReportItemRoute.PATCH(
    new Request(`http://localhost/api/moderation/reports/${reportId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "reviewing" })
    }),
    { params: Promise.resolve({ id: reportId! }) }
  );
  assert.equal(nonAdminPatch.status, 403);

  Reflect.set(process.env, "ADMIN_EMAILS", testUser.email);
  const adminPatch = await moderationReportItemRoute.PATCH(
    new Request(`http://localhost/api/moderation/reports/${reportId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "resolved" })
    }),
    { params: Promise.resolve({ id: reportId! }) }
  );
  assert.equal(adminPatch.status, 200);
  const patched = await readJson<{ report?: { status?: string } }>(adminPatch);
  assert.equal(patched.report?.status, "resolved");

  const queueResolved = await moderationQueueRoute.GET(
    new Request("http://localhost/api/moderation/queue?status=resolved")
  );
  assert.equal(queueResolved.status, 200);
  const queueJson = await readJson<{ items?: Array<{ id?: string; status?: string }> }>(queueResolved);
  assert.equal(queueJson.items?.some((item) => item.id === reportId && item.status === "resolved"), true);
});

test("moderation status update rejects cross-site origin", async () => {
  Reflect.set(process.env, "ADMIN_EMAILS", testUser.email);
  const response = await moderationReportItemRoute.PATCH(
    new Request("http://localhost/api/moderation/reports/any-id", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example"
      },
      body: JSON.stringify({ status: "resolved" })
    }),
    { params: Promise.resolve({ id: "any-id" }) }
  );
  assert.equal(response.status, 403);
  const json = await readJson<{ error?: { code?: string } }>(response);
  assert.equal(json.error?.code, "CSRF_FORBIDDEN");
});
