import { createHash } from "crypto";
import { SupabaseClient } from "@supabase/supabase-js";

export type PersistedUserIdentity = {
  id: string;
  name: string;
  email: string;
};

type ProfileRow = {
  user_id: string;
  display_name: string;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function toDeterministicUuid(seed: string): string {
  const hex = createHash("sha1").update(seed).digest("hex").slice(0, 32).split("");

  hex[12] = "5";
  const variantNibble = parseInt(hex[16] ?? "8", 16);
  hex[16] = ((variantNibble & 0x3) | 0x8).toString(16);

  return [
    hex.slice(0, 8).join(""),
    hex.slice(8, 12).join(""),
    hex.slice(12, 16).join(""),
    hex.slice(16, 20).join(""),
    hex.slice(20, 32).join("")
  ].join("-");
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : "Unknown User";
}

function normalizeEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  if (trimmed.length > 0) return trimmed;
  return "unknown@koreyaro.local";
}

function uniqueById(users: PersistedUserIdentity[]): PersistedUserIdentity[] {
  const map = new Map<string, PersistedUserIdentity>();

  for (const user of users) {
    if (!map.has(user.id)) {
      map.set(user.id, user);
      continue;
    }

    const existing = map.get(user.id);
    if (!existing) continue;

    const next = {
      id: user.id,
      name: user.name.length >= existing.name.length ? user.name : existing.name,
      email: existing.email.endsWith("@koreyaro.local") ? user.email : existing.email
    };

    map.set(user.id, next);
  }

  return [...map.values()];
}

export function buildSyntheticIdentityFromName(name: string): PersistedUserIdentity {
  const normalizedName = normalizeName(name);
  const id = toDeterministicUuid(`koreyaro:seed:${normalizedName.toLowerCase()}`);

  return {
    id,
    name: normalizedName,
    email: `seed-${id.slice(0, 8)}@koreyaro.local`
  };
}

export async function ensureUsersAndProfiles(
  supabase: SupabaseClient,
  users: PersistedUserIdentity[]
): Promise<void> {
  const normalized = uniqueById(
    users
      .filter((user) => isUuid(user.id))
      .map((user) => ({
        id: user.id,
        name: normalizeName(user.name),
        email: normalizeEmail(user.email)
      }))
  );

  if (normalized.length === 0) return;

  const now = new Date().toISOString();

  const { error: userError } = await supabase.from("users").upsert(
    normalized.map((user) => ({
      id: user.id,
      email: user.email,
      created_at: now
    })),
    { onConflict: "id" }
  );

  if (userError) {
    throw new Error(`users upsert failed: ${userError.message}`);
  }

  const { error: profileError } = await supabase.from("profiles").upsert(
    normalized.map((user) => ({
      user_id: user.id,
      display_name: user.name
    })),
    { onConflict: "user_id" }
  );

  if (profileError) {
    throw new Error(`profiles upsert failed: ${profileError.message}`);
  }
}

export async function getDisplayNameMap(
  supabase: SupabaseClient,
  userIds: string[]
): Promise<Map<string, string>> {
  const normalized = [...new Set(userIds.filter((id) => isUuid(id)))];
  if (normalized.length === 0) {
    return new Map<string, string>();
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("user_id, display_name")
    .in("user_id", normalized);

  if (error) {
    throw new Error(`profiles select failed: ${error.message}`);
  }

  const rows = (data ?? []) as ProfileRow[];

  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(row.user_id, row.display_name);
  }

  return map;
}
