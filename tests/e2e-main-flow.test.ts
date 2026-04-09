import assert from "node:assert/strict";
import test from "node:test";

import type { PublicUser } from "../lib/auth/store";

Reflect.set(process.env, "NODE_ENV", "test");

const loginRoute = (await import(new URL("../app/api/auth/login/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const signupRoute = (await import(new URL("../app/api/auth/signup/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const projectsRoute = (await import(new URL("../app/api/projects/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const applicationsRoute = (await import(new URL("../app/api/projects/[id]/applications/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const roomRoute = (await import(new URL("../app/api/projects/[id]/room/route.ts", import.meta.url).href)) as {
  GET: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const projectTasksRoute = (await import(new URL("../app/api/projects/[id]/tasks/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const projectMessagesRoute = (await import(new URL("../app/api/projects/[id]/messages/route.ts", import.meta.url).href)) as {
  POST: (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

const taskItemRoute = (await import(new URL("../app/api/tasks/[taskId]/route.ts", import.meta.url).href)) as {
  PATCH: (request: Request, context: { params: Promise<{ taskId: string }> }) => Promise<Response>;
};

type GlobalWithTestState = typeof globalThis & {
  __koreyaroTestAuthUser?: PublicUser | null;
  __koreyaroAuthStore?: unknown;
  __koreyaroProjectStore?: unknown;
  __koreyaroApplicationStore?: unknown;
  __koreyaroRoomStore?: unknown;
  __koreyaroTaskOwnerStore?: unknown;
  __koreyaroMessageOwnerStore?: unknown;
  __koreyaroRoomSeedPromise?: unknown;
};

type JsonError = {
  error?: {
    code?: string;
    message?: string;
  };
};

type LoginJson = {
  user?: PublicUser;
};

type ProjectCreateJson = {
  project?: {
    id: string;
  };
};

type ApplicationJson = {
  application?: {
    id: string;
  };
};

type RoomJson = {
  projectId: string;
  tasks: Array<{ id: string }>;
  messages: Array<{ id: string }>;
};

type TaskCreateJson = {
  task?: {
    id: string;
    status: string;
  };
};

type MessageCreateJson = {
  message?: {
    id: string;
  };
};

const globalWithTestState = globalThis as GlobalWithTestState;

function setAuthUser(user: PublicUser | null): void {
  globalWithTestState.__koreyaroTestAuthUser = user;
}

function resetState(): void {
  delete globalWithTestState.__koreyaroTestAuthUser;
  delete globalWithTestState.__koreyaroAuthStore;
  delete globalWithTestState.__koreyaroProjectStore;
  delete globalWithTestState.__koreyaroApplicationStore;
  delete globalWithTestState.__koreyaroRoomStore;
  delete globalWithTestState.__koreyaroTaskOwnerStore;
  delete globalWithTestState.__koreyaroMessageOwnerStore;
  delete globalWithTestState.__koreyaroRoomSeedPromise;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function assertStatusWithBody<T extends object>(response: Response, expected: number, context: string): Promise<T> {
  const json = await readJson<T>(response);
  assert.equal(
    response.status,
    expected,
    `${context}: expected ${expected}, got ${response.status}. body=${JSON.stringify(json)}`
  );
  return json;
}

test.beforeEach(() => {
  resetState();
});

test.after(() => {
  delete globalWithTestState.__koreyaroTestAuthUser;
});

test("login -> project create -> apply -> room operations integration stays healthy", async () => {
  const ownerLoginResponse = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "demo@koreyaro.app",
        password: "demo1234"
      })
    })
  );
  const ownerLoginJson = await assertStatusWithBody<LoginJson | JsonError>(
    ownerLoginResponse,
    200,
    "owner login failed in integration flow"
  );
  const owner = (ownerLoginJson as LoginJson).user;
  assert.ok(owner, `owner login response is missing user: ${JSON.stringify(ownerLoginJson)}`);
  assert.match(
    ownerLoginResponse.headers.get("set-cookie") ?? "",
    /koreyaro_session=/,
    "owner login should set session cookie"
  );

  setAuthUser(owner);

  const projectCreateResponse = await projectsRoute.POST(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "E2E integration project",
        summary: "end-to-end flow verification",
        region: "東京都",
        requiredCommitmentLevel: 6
      })
    })
  );
  const projectCreateJson = await assertStatusWithBody<ProjectCreateJson | JsonError>(
    projectCreateResponse,
    201,
    "project creation failed in integration flow"
  );
  const projectId = (projectCreateJson as ProjectCreateJson).project?.id;
  assert.ok(projectId, `project creation response is missing project.id: ${JSON.stringify(projectCreateJson)}`);

  const applicantEmail = `e2e-applicant-${Date.now()}@koreyaro.test`;
  const applicantSignupResponse = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "E2E Applicant",
        email: applicantEmail,
        password: "password123"
      })
    })
  );
  const applicantSignupJson = await assertStatusWithBody<LoginJson | JsonError>(
    applicantSignupResponse,
    201,
    "applicant signup failed in integration flow"
  );
  const applicant = (applicantSignupJson as LoginJson).user;
  assert.ok(applicant, `applicant signup response is missing user: ${JSON.stringify(applicantSignupJson)}`);

  setAuthUser(applicant);

  const applyResponse = await applicationsRoute.POST(
    new Request(`http://localhost/api/projects/${projectId}/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: "I can contribute to this project.",
        commitmentLevel: 6,
        availableHoursPerWeek: 8
      })
    }),
    { params: Promise.resolve({ id: projectId! }) }
  );
  const applyJson = await assertStatusWithBody<ApplicationJson | JsonError>(
    applyResponse,
    201,
    "project application failed in integration flow"
  );
  assert.ok((applyJson as ApplicationJson).application?.id, `application response is missing id: ${JSON.stringify(applyJson)}`);

  setAuthUser(owner);

  const roomResponse = await roomRoute.GET(
    new Request(`http://localhost/api/projects/${projectId}/room`),
    { params: Promise.resolve({ id: projectId! }) }
  );
  const roomJson = await assertStatusWithBody<RoomJson | JsonError>(roomResponse, 200, "room fetch failed in integration flow");
  assert.equal((roomJson as RoomJson).projectId, projectId, `room projectId mismatch: ${JSON.stringify(roomJson)}`);

  const taskCreateResponse = await projectTasksRoute.POST(
    new Request(`http://localhost/api/projects/${projectId}/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "E2E task create" })
    }),
    { params: Promise.resolve({ id: projectId! }) }
  );
  const taskCreateJson = await assertStatusWithBody<TaskCreateJson | JsonError>(
    taskCreateResponse,
    201,
    "room task create failed in integration flow"
  );
  const taskId = (taskCreateJson as TaskCreateJson).task?.id;
  assert.ok(taskId, `task create response is missing task.id: ${JSON.stringify(taskCreateJson)}`);

  const taskUpdateResponse = await taskItemRoute.PATCH(
    new Request(`http://localhost/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "doing" })
    }),
    { params: Promise.resolve({ taskId: taskId! }) }
  );
  const taskUpdateJson = await assertStatusWithBody<TaskCreateJson | JsonError>(
    taskUpdateResponse,
    200,
    "room task update failed in integration flow"
  );
  assert.equal((taskUpdateJson as TaskCreateJson).task?.status, "doing", `task status update did not persist: ${JSON.stringify(taskUpdateJson)}`);

  const messageCreateResponse = await projectMessagesRoute.POST(
    new Request(`http://localhost/api/projects/${projectId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "E2E room message" })
    }),
    { params: Promise.resolve({ id: projectId! }) }
  );
  const messageCreateJson = await assertStatusWithBody<MessageCreateJson | JsonError>(
    messageCreateResponse,
    201,
    "room message create failed in integration flow"
  );
  assert.ok((messageCreateJson as MessageCreateJson).message?.id, `message create response is missing id: ${JSON.stringify(messageCreateJson)}`);
});
