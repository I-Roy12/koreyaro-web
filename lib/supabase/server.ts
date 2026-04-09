import { createClient } from "@supabase/supabase-js";

function parseHttpUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isLikelySupabaseKey(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("eyJ")) return true;
  if (trimmed.startsWith("sb_")) return true;
  return false;
}

function resolveServerSupabaseEnv() {
  const supabaseUrl = parseHttpUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const serviceRoleKeyRaw = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const serviceRoleKey = serviceRoleKeyRaw.trim();

  if (!supabaseUrl || !isLikelySupabaseKey(serviceRoleKey)) {
    return null;
  }

  return { supabaseUrl, serviceRoleKey };
}

export function getServerSupabaseClient() {
  const resolved = resolveServerSupabaseEnv();

  if (!resolved) {
    throw new Error("Supabase server env vars are missing.");
  }

  return createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

export function maybeGetServerSupabaseClient() {
  const resolved = resolveServerSupabaseEnv();

  if (!resolved) {
    return null;
  }

  try {
    return createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  } catch {
    return null;
  }
}
