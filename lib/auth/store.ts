import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "crypto";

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

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroAuthStore: AuthStore | undefined;
}

const LEGACY_SALT = "koreyaro-auth-v1";
const HASH_VERSION = "s2";
const SCRYPT_KEY_LENGTH = 32;
export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
export const DEMO_USER_NAME = "Demo User";
export const DEMO_USER_EMAIL = "demo@koreyaro.app";
const DEMO_USER_CREATED_AT = "2026-03-01T00:00:00.000Z";
const DUMMY_HASH = hashPassword("dummy-password-for-timing");

function nowIso(): string {
  return new Date().toISOString();
}

function toPublicUser(user: AuthUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt
  };
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const digest = scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString("hex");
  return `${HASH_VERSION}$${salt}$${digest}`;
}

function verifyPassword(password: string, hash: string): boolean {
  const parts = hash.split("$");
  let incoming: Buffer;
  let existing: Buffer;

  if (parts.length === 3 && parts[0] === HASH_VERSION && parts[1] && parts[2]) {
    incoming = Buffer.from(scryptSync(password, parts[1], SCRYPT_KEY_LENGTH).toString("hex"), "hex");
    existing = Buffer.from(parts[2], "hex");
  } else {
    incoming = Buffer.from(scryptSync(password, LEGACY_SALT, SCRYPT_KEY_LENGTH).toString("hex"), "hex");
    existing = Buffer.from(hash, "hex");
  }

  if (incoming.length !== existing.length) return false;
  return timingSafeEqual(incoming, existing);
}

function getStore(): AuthStore {
  if (!globalThis.__koreyaroAuthStore) {
    const usersByEmail = new Map<string, AuthUser>();
    const usersById = new Map<string, AuthUser>();

    globalThis.__koreyaroAuthStore = {
      usersByEmail,
      usersById
    };
  }

  const store = globalThis.__koreyaroAuthStore;
  const existingDemoUser = store.usersByEmail.get(DEMO_USER_EMAIL);
  if (!existingDemoUser) {
    const demoUser: AuthUser = {
      id: DEMO_USER_ID,
      name: DEMO_USER_NAME,
      email: DEMO_USER_EMAIL,
      passwordHash: hashPassword("demo1234"),
      createdAt: DEMO_USER_CREATED_AT
    };
    store.usersByEmail.set(demoUser.email, demoUser);
    store.usersById.set(demoUser.id, demoUser);
  }

  return store;
}

export function createUser(input: { name: string; email: string; password: string }): { user?: PublicUser; error?: string } {
  const store = getStore();
  const email = input.email.trim().toLowerCase();

  if (store.usersByEmail.has(email)) {
    return { error: "email already exists" };
  }

  const user: AuthUser = {
    id: randomUUID(),
    name: input.name.trim(),
    email,
    passwordHash: hashPassword(input.password),
    createdAt: nowIso()
  };

  store.usersByEmail.set(email, user);
  store.usersById.set(user.id, user);

  return { user: toPublicUser(user) };
}

export function authenticateUser(input: {
  email: string;
  password: string;
}): { user?: PublicUser; error?: string } {
  const store = getStore();
  const email = input.email.trim().toLowerCase();
  const user = store.usersByEmail.get(email);
  if (!user) {
    verifyPassword(input.password, DUMMY_HASH);
    return { error: "invalid credentials" };
  }

  if (!verifyPassword(input.password, user.passwordHash)) {
    return { error: "invalid credentials" };
  }

  return { user: toPublicUser(user) };
}
