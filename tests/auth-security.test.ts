import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import test from "node:test";

const storeModule = (await import(new URL("../lib/auth/store.ts", import.meta.url).href)) as typeof import("../lib/auth/store");
const { authenticateUser, createUser, DEMO_USER_EMAIL, DEMO_USER_ID } = storeModule;
const sessionModule = (await import(new URL("../lib/auth/session.ts", import.meta.url).href)) as typeof import("../lib/auth/session");
const { createSessionToken, getCurrentUser, getSessionClearCookieOptions, getSessionCookieOptions } = sessionModule;

type AuthUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

type AuthStore = {
  usersByEmail: Map<string, AuthUser>;
  usersById: Map<string, AuthUser>;
};

const globalWithStore = globalThis as typeof globalThis & { __koreyaroAuthStore?: AuthStore };

function resetAuthStore(): void {
  delete globalWithStore.__koreyaroAuthStore;
}

test("newly created users can authenticate with salted hash format", () => {
  resetAuthStore();
  const created = createUser({
    name: "Security Tester",
    email: "security@example.com",
    password: "passw0rd-1234"
  });

  assert.ok(created.user);

  const auth = authenticateUser({
    email: "security@example.com",
    password: "passw0rd-1234"
  });
  assert.ok(auth.user);
  assert.equal(auth.user?.email, "security@example.com");
});

test("legacy password hashes still authenticate for backward compatibility", () => {
  const passwordHash = scryptSync("legacy-password-1", "koreyaro-auth-v1", 32).toString("hex");
  const legacyUser: AuthUser = {
    id: "00000000-0000-4000-8000-000000000010",
    name: "Legacy User",
    email: "legacy@example.com",
    passwordHash,
    createdAt: "2026-03-01T00:00:00.000Z"
  };

  globalWithStore.__koreyaroAuthStore = {
    usersByEmail: new Map([[legacyUser.email, legacyUser]]),
    usersById: new Map([[legacyUser.id, legacyUser]])
  };

  const auth = authenticateUser({
    email: "legacy@example.com",
    password: "legacy-password-1"
  });

  assert.ok(auth.user);
  assert.equal(auth.user?.email, "legacy@example.com");
});

test("authentication rejects wrong password with generic message", () => {
  resetAuthStore();
  createUser({
    name: "Auth User",
    email: "auth@example.com",
    password: "correct-password-1"
  });

  const auth = authenticateUser({
    email: "auth@example.com",
    password: "wrong-password"
  });

  assert.equal(auth.user, undefined);
  assert.equal(auth.error, "invalid credentials");
});

test("demo user can authenticate even when global store exists without demo seed", () => {
  const arbitraryUser: AuthUser = {
    id: "00000000-0000-4000-8000-000000000020",
    name: "Arbitrary User",
    email: "arbitrary@example.com",
    passwordHash: scryptSync("arbitrary-pass-1", "koreyaro-auth-v1", 32).toString("hex"),
    createdAt: "2026-03-01T00:00:00.000Z"
  };

  globalWithStore.__koreyaroAuthStore = {
    usersByEmail: new Map([[arbitraryUser.email, arbitraryUser]]),
    usersById: new Map([[arbitraryUser.id, arbitraryUser]])
  };

  const auth = authenticateUser({
    email: DEMO_USER_EMAIL,
    password: "demo1234"
  });

  assert.ok(auth.user);
  assert.equal(auth.user?.email, DEMO_USER_EMAIL);
  assert.equal(auth.user?.id, DEMO_USER_ID);
});

test("session cookie options keep auth cookies scoped and httpOnly", () => {
  const options = getSessionCookieOptions();
  assert.equal(options.path, "/");
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, "lax");
  assert.equal(typeof options.maxAge, "number");
  assert.equal(options.maxAge > 0, true);
});

test("session clear options force immediate expiry", () => {
  const options = getSessionClearCookieOptions();
  assert.equal(options.maxAge, 0);
  assert.ok(options.expires instanceof Date);
  assert.equal(options.expires?.getTime(), 0);
});

test("session token creation returns signed two-part token", () => {
  const token = createSessionToken({
    id: DEMO_USER_ID,
    name: "Demo User",
    email: DEMO_USER_EMAIL,
    createdAt: "2026-03-01T00:00:00.000Z"
  });

  const parts = token.split(".");
  assert.equal(parts.length, 2);
  assert.equal(parts[0]?.length > 0, true);
  assert.equal(parts[1]?.length > 0, true);
});

test("getCurrentUser fails closed without request cookie context", async () => {
  const user = await getCurrentUser();
  assert.equal(user, null);
});
