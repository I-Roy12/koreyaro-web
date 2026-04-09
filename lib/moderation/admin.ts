import type { PublicUser } from "@/lib/auth/store";
import { DEMO_USER_EMAIL } from "@/lib/auth/store";

function parseSet(value: string | undefined): Set<string> {
  if (!value?.trim()) return new Set<string>();
  return new Set(
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
  );
}

export function isModerationAdmin(user: PublicUser): boolean {
  const adminEmails = new Set(Array.from(parseSet(process.env.ADMIN_EMAILS), (email) => email.toLowerCase()));
  const adminIds = parseSet(process.env.ADMIN_USER_IDS);

  if (adminEmails.has(user.email.toLowerCase())) return true;
  if (adminIds.has(user.id)) return true;

  if (process.env.NODE_ENV !== "production" && user.email.toLowerCase() === DEMO_USER_EMAIL.toLowerCase()) {
    return true;
  }

  return false;
}
