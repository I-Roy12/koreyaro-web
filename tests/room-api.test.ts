import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import type { PublicUser } from "../lib/auth/store";

Reflect.set(process.env, "NODE_ENV", "test");

const projectTasksRoute = (await import(new URL("../app/api/projects/[id]/tasks/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const projectMessagesRoute = (await import(new URL("../app/api/projects/[id]/messages/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const taskItemRoute = (await import(new URL("../app/api/tasks/[taskId]/route.ts", import.meta.url).href)) as {
  PATCH: (request: Request, context: { params: Promise<{ taskId: string }> }) => Promise<Response>;
  DELETE: (request: Request, context: { params: Promise<{ taskId: string }> }) => Promise<Response>;
};

const messageItemRoute = (await import(new URL("../app/api/messages/[messageId]/route.ts", import.meta.url).href)) as {
  PATCH: (request: Request, context: { params: Promise<{ messageId: string }> }) => Promise<Response>;
  DELETE: (request: Request, context: { params: Promise<{ messageId: string }> }) => Promise<Response>;
};

const { SEED_PROJECT_IDS } = (await import(
  new URL("../lib/projects/seed-project-ids.ts", import.meta.url).href
)) as typeof import("../lib/projects/seed-project-ids");

const { buildSyntheticIdentityFromName } = (await import(
  new URL("../lib/repositories/supabase-identity.ts", import.meta.url).href
)) as typeof import("../lib/repositories/supabase-identity");

type JsonError = {
  error?: {
    code?: string;
    message?: string;
  };
};

type TaskCreateResponse = {
  task: {
    id: string;
  };
};

type MessageCreateResponse = {
  message: {
    id: string;
  };
};

type GlobalWithTestAuth = typeof globalThis & {
  __koreyaroTestAuthUser?: PublicUser | null;
  __koreyaroRoomStore?: unknown;
  __koreyaroTaskOwnerStore?: unknown;
  __koreyaroMessageOwnerStore?: unknown;
  __koreyaroRoomSeedPromise?: unknown;
};

const globalWithTestAuth = globalThis as GlobalWithTestAuth;

const ownerUser = makeUser("Room Owner", "room-owner@koreyaro.test");
const otherUser = makeUser("Room Other", "room-other@koreyaro.test");

function makeUser(name: string, email: string): PublicUser {
  return {
    id: buildSyntheticIdentityFromName(name).id,
    name,
    email,
    createdAt: "2026-03-02T00:00:00.000Z"
  };
}

function setAuthUser(user: PublicUser | null): void {
  globalWithTestAuth.__koreyaroTestAuthUser = user;
}

function resetRoomStores(): void {
  delete globalWithTestAuth.__koreyaroRoomStore;
  delete globalWithTestAuth.__koreyaroTaskOwnerStore;
  delete globalWithTestAuth.__koreyaroMessageOwnerStore;
  delete globalWithTestAuth.__koreyaroRoomSeedPromise;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function assertStatus(actual: number, expected: number, context: string): void {
  assert.equal(actual, expected, `${context}: expected ${expected}, got ${actual}`);
}

async function createOwnedTask(user: PublicUser): Promise<string> {
  setAuthUser(user);

  const response = await projectTasksRoute.POST(
    new Request(`http://localhost/api/projects/${SEED_PROJECT_IDS.p1}/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: `task-${randomUUID()}`,
        description: "regression task"
      })
    }),
    { params: Promise.resolve({ id: SEED_PROJECT_IDS.p1 }) }
  );

  const json = await readJson<TaskCreateResponse | JsonError>(response);
  assertStatus(response.status, 201, `create task failed: ${JSON.stringify(json)}`);

  return (json as TaskCreateResponse).task.id;
}

async function createOwnedMessage(user: PublicUser): Promise<string> {
  setAuthUser(user);

  const response = await projectMessagesRoute.POST(
    new Request(`http://localhost/api/projects/${SEED_PROJECT_IDS.p1}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: `message-${randomUUID()}` })
    }),
    { params: Promise.resolve({ id: SEED_PROJECT_IDS.p1 }) }
  );

  const json = await readJson<MessageCreateResponse | JsonError>(response);
  assertStatus(response.status, 201, `create message failed: ${JSON.stringify(json)}`);

  return (json as MessageCreateResponse).message.id;
}

test.beforeEach(() => {
  resetRoomStores();
  setAuthUser(ownerUser);
});

test.after(() => {
  delete globalWithTestAuth.__koreyaroTestAuthUser;
});

test("task edit returns 200/401/403/404", async () => {
  const taskId = await createOwnedTask(ownerUser);

  setAuthUser(ownerUser);
  const ok = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "updated title" })
    }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(ok.status, 200, "task edit owner");

  setAuthUser(null);
  const unauthorized = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "ignored" })
    }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(unauthorized.status, 401, "task edit unauthorized");

  setAuthUser(otherUser);
  const forbidden = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "should fail" })
    }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(forbidden.status, 403, "task edit forbidden");

  setAuthUser(ownerUser);
  const notFoundId = randomUUID();
  const notFound = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${notFoundId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "none" })
    }),
    { params: Promise.resolve({ taskId: notFoundId }) }
  );
  assertStatus(notFound.status, 404, "task edit not found");
});

test("task delete returns 200/401/403/404", async () => {
  const taskId = await createOwnedTask(ownerUser);

  setAuthUser(null);
  const unauthorized = await taskItemRoute.DELETE(
    new Request(`http://localhost/api/tasks/${taskId}`, { method: "DELETE" }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(unauthorized.status, 401, "task delete unauthorized");

  setAuthUser(otherUser);
  const forbidden = await taskItemRoute.DELETE(
    new Request(`http://localhost/api/tasks/${taskId}`, { method: "DELETE" }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(forbidden.status, 403, "task delete forbidden");

  setAuthUser(ownerUser);
  const ok = await taskItemRoute.DELETE(
    new Request(`http://localhost/api/tasks/${taskId}`, { method: "DELETE" }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(ok.status, 200, "task delete owner");

  const notFoundId = randomUUID();
  const notFound = await taskItemRoute.DELETE(
    new Request(`http://localhost/api/tasks/${notFoundId}`, { method: "DELETE" }),
    { params: Promise.resolve({ taskId: notFoundId }) }
  );
  assertStatus(notFound.status, 404, "task delete not found");
});

test("message edit returns 200/401/403/404", async () => {
  const messageId = await createOwnedMessage(ownerUser);

  setAuthUser(ownerUser);
  const ok = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${messageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "updated body" })
    }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(ok.status, 200, "message edit owner");

  setAuthUser(null);
  const unauthorized = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${messageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "ignored" })
    }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(unauthorized.status, 401, "message edit unauthorized");

  setAuthUser(otherUser);
  const forbidden = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${messageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "should fail" })
    }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(forbidden.status, 403, "message edit forbidden");

  setAuthUser(ownerUser);
  const notFoundId = randomUUID();
  const notFound = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${notFoundId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "none" })
    }),
    { params: Promise.resolve({ messageId: notFoundId }) }
  );
  assertStatus(notFound.status, 404, "message edit not found");
});

test("message delete returns 200/401/403/404", async () => {
  const messageId = await createOwnedMessage(ownerUser);

  setAuthUser(null);
  const unauthorized = await messageItemRoute.DELETE(
    new Request(`http://localhost/api/messages/${messageId}`, { method: "DELETE" }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(unauthorized.status, 401, "message delete unauthorized");

  setAuthUser(otherUser);
  const forbidden = await messageItemRoute.DELETE(
    new Request(`http://localhost/api/messages/${messageId}`, { method: "DELETE" }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(forbidden.status, 403, "message delete forbidden");

  setAuthUser(ownerUser);
  const ok = await messageItemRoute.DELETE(
    new Request(`http://localhost/api/messages/${messageId}`, { method: "DELETE" }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(ok.status, 200, "message delete owner");

  const notFoundId = randomUUID();
  const notFound = await messageItemRoute.DELETE(
    new Request(`http://localhost/api/messages/${notFoundId}`, { method: "DELETE" }),
    { params: Promise.resolve({ messageId: notFoundId }) }
  );
  assertStatus(notFound.status, 404, "message delete not found");
});

test("validation returns 400 for empty title/body", async () => {
  const taskId = await createOwnedTask(ownerUser);
  const messageId = await createOwnedMessage(ownerUser);

  setAuthUser(ownerUser);
  const taskValidation = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "   " })
    }),
    { params: Promise.resolve({ taskId }) }
  );
  assertStatus(taskValidation.status, 400, "task edit empty title");

  const messageValidation = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${messageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "   " })
    }),
    { params: Promise.resolve({ messageId }) }
  );
  assertStatus(messageValidation.status, 400, "message edit empty body");
});

test("id probing returns consistent 401/404 across task/message edit/delete", async () => {
  const unknownTaskId = randomUUID();
  const unknownMessageId = randomUUID();

  setAuthUser(null);
  const taskPatchUnauthorized = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${unknownTaskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "ignored" })
    }),
    { params: Promise.resolve({ taskId: unknownTaskId }) }
  );
  assertStatus(taskPatchUnauthorized.status, 401, "task edit unknown unauthorized");

  const taskDeleteUnauthorized = await taskItemRoute.DELETE(
    new Request(`http://localhost/api/tasks/${unknownTaskId}`, { method: "DELETE" }),
    { params: Promise.resolve({ taskId: unknownTaskId }) }
  );
  assertStatus(taskDeleteUnauthorized.status, 401, "task delete unknown unauthorized");

  const messagePatchUnauthorized = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${unknownMessageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "ignored" })
    }),
    { params: Promise.resolve({ messageId: unknownMessageId }) }
  );
  assertStatus(messagePatchUnauthorized.status, 401, "message edit unknown unauthorized");

  const messageDeleteUnauthorized = await messageItemRoute.DELETE(
    new Request(`http://localhost/api/messages/${unknownMessageId}`, { method: "DELETE" }),
    { params: Promise.resolve({ messageId: unknownMessageId }) }
  );
  assertStatus(messageDeleteUnauthorized.status, 401, "message delete unknown unauthorized");

  setAuthUser(otherUser);
  const taskPatchNotFound = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${unknownTaskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "ignored" })
    }),
    { params: Promise.resolve({ taskId: unknownTaskId }) }
  );
  assertStatus(taskPatchNotFound.status, 404, "task edit unknown other user");

  const taskDeleteNotFound = await taskItemRoute.DELETE(
    new Request(`http://localhost/api/tasks/${unknownTaskId}`, { method: "DELETE" }),
    { params: Promise.resolve({ taskId: unknownTaskId }) }
  );
  assertStatus(taskDeleteNotFound.status, 404, "task delete unknown other user");

  const messagePatchNotFound = await messageItemRoute.PATCH(
    new Request(`http://localhost/api/messages/${unknownMessageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "ignored" })
    }),
    { params: Promise.resolve({ messageId: unknownMessageId }) }
  );
  assertStatus(messagePatchNotFound.status, 404, "message edit unknown other user");

  const messageDeleteNotFound = await messageItemRoute.DELETE(
    new Request(`http://localhost/api/messages/${unknownMessageId}`, { method: "DELETE" }),
    { params: Promise.resolve({ messageId: unknownMessageId }) }
  );
  assertStatus(messageDeleteNotFound.status, 404, "message delete unknown other user");
});
