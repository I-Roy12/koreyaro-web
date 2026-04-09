import assert from "node:assert/strict";
import test from "node:test";
import type { PublicUser } from "../lib/auth/store";

Reflect.set(process.env, "NODE_ENV", "test");

const projectsRoute = (await import(new URL("../app/api/projects/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
  POST: (request: Request) => Promise<Response>;
};

const projectByIdRoute = (await import(new URL("../app/api/projects/[id]/route.ts", import.meta.url).href)) as {
  GET: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const applicationsRoute = (await import(new URL("../app/api/projects/[id]/applications/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

type GlobalWithTestAuth = typeof globalThis & {
  __koreyaroTestAuthUser?: PublicUser | null;
  __koreyaroProjectStore?: unknown;
  __koreyaroApplicationStore?: unknown;
};

const globalWithTestAuth = globalThis as GlobalWithTestAuth;

const testUser: PublicUser = {
  id: "00000000-0000-4000-8000-00000000f101",
  name: "Flow Tester",
  email: "flow-tester@koreyaro.test",
  createdAt: "2026-03-02T00:00:00.000Z"
};

function setAuthUser(user: PublicUser | null): void {
  globalWithTestAuth.__koreyaroTestAuthUser = user;
}

function resetStores(): void {
  delete globalWithTestAuth.__koreyaroProjectStore;
  delete globalWithTestAuth.__koreyaroApplicationStore;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

test.beforeEach(() => {
  resetStores();
  setAuthUser(testUser);
});

test.after(() => {
  delete globalWithTestAuth.__koreyaroTestAuthUser;
});

test("project create -> list -> detail -> apply flow works", async () => {
  const createResponse = await projectsRoute.POST(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Flow test project",
        summary: "Flow summary",
        region: "東京都",
        requiredCommitmentLevel: 6
      })
    })
  );

  assert.equal(createResponse.status, 201);
  const created = await readJson<{ project: { id: string; region: string } }>(createResponse);
  assert.equal(created.project.region, "東京都");

  const listResponse = await projectsRoute.GET(
    new Request("http://localhost/api/projects?region=%E6%9D%B1%E4%BA%AC%E9%83%BD")
  );
  assert.equal(listResponse.status, 200);
  const listed = await readJson<{ items: Array<{ id: string; region: string }> }>(listResponse);
  assert.equal(listed.items.some((item) => item.id === created.project.id), true);

  const detailResponse = await projectByIdRoute.GET(
    new Request(`http://localhost/api/projects/${created.project.id}`),
    { params: Promise.resolve({ id: created.project.id }) }
  );
  assert.equal(detailResponse.status, 200);
  const detail = await readJson<{ project: { id: string } }>(detailResponse);
  assert.equal(detail.project.id, created.project.id);

  const applyResponse = await applicationsRoute.POST(
    new Request(`http://localhost/api/projects/${created.project.id}/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: "I can contribute",
        commitmentLevel: 6,
        availableHoursPerWeek: 8
      })
    }),
    { params: Promise.resolve({ id: created.project.id }) }
  );
  assert.equal(applyResponse.status, 201);
});

test("project create/apply require login", async () => {
  setAuthUser(null);

  const createResponse = await projectsRoute.POST(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "unauthorized",
        summary: "unauthorized",
        requiredCommitmentLevel: 5
      })
    })
  );
  assert.equal(createResponse.status, 401);

  const applyResponse = await applicationsRoute.POST(
    new Request("http://localhost/api/projects/non-existent/applications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: "unauthorized",
        commitmentLevel: 5
      })
    }),
    { params: Promise.resolve({ id: "non-existent" }) }
  );
  assert.equal(applyResponse.status, 401);
});

test("project create/apply reject cross-site origin", async () => {
  setAuthUser(testUser);

  const createResponse = await projectsRoute.POST(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example"
      },
      body: JSON.stringify({
        title: "csrf test",
        summary: "csrf test summary",
        requiredCommitmentLevel: 5
      })
    })
  );
  assert.equal(createResponse.status, 403);
  const createJson = await readJson<{ error?: { code?: string } }>(createResponse);
  assert.equal(createJson.error?.code, "CSRF_FORBIDDEN");

  const applyResponse = await applicationsRoute.POST(
    new Request("http://localhost/api/projects/non-existent/applications", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example"
      },
      body: JSON.stringify({
        message: "csrf",
        commitmentLevel: 5
      })
    }),
    { params: Promise.resolve({ id: "non-existent" }) }
  );
  assert.equal(applyResponse.status, 403);
  const applyJson = await readJson<{ error?: { code?: string } }>(applyResponse);
  assert.equal(applyJson.error?.code, "CSRF_FORBIDDEN");
});
