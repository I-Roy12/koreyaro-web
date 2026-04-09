import assert from "node:assert/strict";
import test from "node:test";

const loginRoute = (await import(new URL("../app/api/auth/login/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const signupRoute = (await import(new URL("../app/api/auth/signup/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};

const logoutRoute = (await import(new URL("../app/api/auth/logout/route.ts", import.meta.url).href)) as {
  POST: (request: Request) => Promise<Response>;
};
const meRoute = (await import(new URL("../app/api/me/route.ts", import.meta.url).href)) as {
  GET: (request: Request) => Promise<Response>;
};

type GlobalWithAuthStore = typeof globalThis & {
  __koreyaroAuthStore?: unknown;
};

const globalWithAuthStore = globalThis as GlobalWithAuthStore;

function resetAuthStore(): void {
  delete globalWithAuthStore.__koreyaroAuthStore;
}

function extractSetCookie(response: Response): string {
  return response.headers.get("set-cookie") ?? "";
}

function assertNoStore(response: Response): void {
  const cacheControl = response.headers.get("cache-control") ?? "";
  assert.match(cacheControl, /no-store/i);
}

test.beforeEach(() => {
  resetAuthStore();
});

test("login route sets session cookie for demo account", async () => {
  const response = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "demo@koreyaro.app",
        password: "demo1234"
      })
    })
  );

  assert.equal(response.status, 200);
  assertNoStore(response);
  const setCookie = extractSetCookie(response);
  assert.match(setCookie, /koreyaro_session=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Path=\//i);
});

test("login route returns 401 and no cookie for wrong credentials", async () => {
  const response = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "demo@koreyaro.app",
        password: "wrong-password"
      })
    })
  );

  assert.equal(response.status, 401);
  assertNoStore(response);
  const setCookie = extractSetCookie(response);
  assert.equal(setCookie, "");
});

test("login route rejects cross-site origin", async () => {
  const response = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example"
      },
      body: JSON.stringify({
        email: "demo@koreyaro.app",
        password: "demo1234"
      })
    })
  );

  assert.equal(response.status, 403);
  assertNoStore(response);
  const json = (await response.json()) as { error?: { code?: string } };
  assert.equal(json.error?.code, "CSRF_FORBIDDEN");
});

test("login route fails safely with 500 when auth store is corrupted", async () => {
  Reflect.set(
    globalThis,
    "__koreyaroAuthStore",
    {} as unknown as NonNullable<(typeof globalThis)["__koreyaroAuthStore"]>
  );

  const response = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "demo@koreyaro.app",
        password: "demo1234"
      })
    })
  );

  assert.equal(response.status, 500);
  assertNoStore(response);
});

test("signup route sets session cookie", async () => {
  const response = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Signup User",
        email: "signup-user@koreyaro.test",
        password: "password123"
      })
    })
  );

  assert.equal(response.status, 201);
  assertNoStore(response);
  const setCookie = extractSetCookie(response);
  assert.match(setCookie, /koreyaro_session=/);
  assert.match(setCookie, /HttpOnly/i);
});

test("signup route fails safely with 500 when auth store is corrupted", async () => {
  Reflect.set(
    globalThis,
    "__koreyaroAuthStore",
    {} as unknown as NonNullable<(typeof globalThis)["__koreyaroAuthStore"]>
  );

  const response = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Broken Store",
        email: "broken-store@koreyaro.test",
        password: "password123"
      })
    })
  );

  assert.equal(response.status, 500);
  assertNoStore(response);
});

test("logout route clears session cookie", async () => {
  const response = await logoutRoute.POST(
    new Request("http://localhost/api/auth/logout", {
      method: "POST"
    })
  );
  assert.equal(response.status, 200);
  assertNoStore(response);

  const setCookie = extractSetCookie(response);
  assert.match(setCookie, /koreyaro_session=/);
  assert.match(setCookie, /Max-Age=0/i);
  assert.match(setCookie, /Expires=/i);
});

test("logout route rejects cross-site origin", async () => {
  const response = await logoutRoute.POST(
    new Request("http://localhost/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://evil.example"
      }
    })
  );
  assert.equal(response.status, 403);
  assertNoStore(response);
  const json = (await response.json()) as { error?: { code?: string } };
  assert.equal(json.error?.code, "CSRF_FORBIDDEN");
});

test("me route response is no-store", async () => {
  const response = await meRoute.GET(new Request("http://localhost/api/me"));
  assert.equal(response.status, 401);
  assertNoStore(response);
});
