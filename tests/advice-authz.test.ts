import assert from "node:assert/strict";
import test from "node:test";
import type { PublicUser } from "../lib/auth/store";

Reflect.set(process.env, "NODE_ENV", "test");

const adviceSessionsRoute = (await import(new URL("../app/api/advice/sessions/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const adviceSessionByIdRoute = (await import(new URL("../app/api/advice/sessions/[id]/route.ts", import.meta.url).href)) as {
  GET: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const adviceMessagesRoute = (await import(new URL("../app/api/advice/sessions/[id]/messages/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const adviceCloseRoute = (await import(new URL("../app/api/advice/sessions/[id]/close/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const adviceReviewRoute = (await import(new URL("../app/api/advice/sessions/[id]/review/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const adviceTaskizeRoute = (await import(new URL("../app/api/advice/sessions/[id]/taskize/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const adviceCheckoutRoute = (await import(new URL("../app/api/advice/sessions/[id]/checkout/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

type GlobalWithTestState = typeof globalThis & {
  __koreyaroTestAuthUser?: PublicUser | null;
  __koreyaroAdviceStore?: unknown;
  __koreyaroAdviceSeedPromise?: unknown;
};

const globalWithTestState = globalThis as GlobalWithTestState;

const ownerUser: PublicUser = {
  id: "00000000-0000-4000-8000-00000000a001",
  name: "Advice Owner",
  email: "advice-owner@koreyaro.test",
  createdAt: "2026-03-02T00:00:00.000Z"
};

const outsiderUser: PublicUser = {
  id: "00000000-0000-4000-8000-00000000a002",
  name: "Advice Outsider",
  email: "advice-outsider@koreyaro.test",
  createdAt: "2026-03-02T00:00:00.000Z"
};

function setAuthUser(user: PublicUser | null): void {
  globalWithTestState.__koreyaroTestAuthUser = user;
}

function resetAdviceState(): void {
  delete globalWithTestState.__koreyaroAdviceStore;
  delete globalWithTestState.__koreyaroAdviceSeedPromise;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

test.beforeEach(() => {
  resetAdviceState();
  setAuthUser(ownerUser);
});

test.after(() => {
  delete globalWithTestState.__koreyaroTestAuthUser;
});

test("advice session endpoints return 403 for non-owner user", async () => {
  const createResponse = await adviceSessionsRoute.POST(
    new Request("http://localhost/api/advice/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "ai",
        title: "Authz test advice",
        promptContext: "authz test context",
        priceYen: 300
      })
    })
  );

  assert.equal(createResponse.status, 201);
  const createJson = await readJson<{ id?: string; error?: { message?: string } }>(createResponse);
  const sessionId = createJson.id;
  assert.ok(sessionId, `session create response missing id: ${JSON.stringify(createJson)}`);

  setAuthUser(outsiderUser);

  const byIdResponse = await adviceSessionByIdRoute.GET(
    new Request(`http://localhost/api/advice/sessions/${sessionId}`),
    { params: Promise.resolve({ id: sessionId! }) }
  );
  assert.equal(byIdResponse.status, 403);

  const messageResponse = await adviceMessagesRoute.POST(
    new Request(`http://localhost/api/advice/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "should be forbidden" })
    }),
    { params: Promise.resolve({ id: sessionId! }) }
  );
  assert.equal(messageResponse.status, 403);

  const closeResponse = await adviceCloseRoute.POST(
    new Request(`http://localhost/api/advice/sessions/${sessionId}/close`, { method: "POST" }),
    { params: Promise.resolve({ id: sessionId! }) }
  );
  assert.equal(closeResponse.status, 403);

  const reviewResponse = await adviceReviewRoute.POST(
    new Request(`http://localhost/api/advice/sessions/${sessionId}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        rating: 5,
        usefulnessScore: 5,
        commitmentAlignmentScore: 5,
        comment: "forbidden test"
      })
    }),
    { params: Promise.resolve({ id: sessionId! }) }
  );
  assert.equal(reviewResponse.status, 403);

  const taskizeResponse = await adviceTaskizeRoute.POST(
    new Request(`http://localhost/api/advice/sessions/${sessionId}/taskize`, { method: "POST" }),
    { params: Promise.resolve({ id: sessionId! }) }
  );
  assert.equal(taskizeResponse.status, 403);

  const checkoutResponse = await adviceCheckoutRoute.POST(
    new Request(`http://localhost/api/advice/sessions/${sessionId}/checkout`, { method: "POST" }),
    { params: Promise.resolve({ id: sessionId! }) }
  );
  assert.equal(checkoutResponse.status, 403);
});
