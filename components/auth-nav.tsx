"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";

type AuthUser = {
  id: string;
  name: string;
  email: string;
};

type AuthNavProps = {
  compact?: boolean;
};

export function AuthNav({ compact = false }: AuthNavProps) {
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    try {
      const { response, data: json } = await fetchJsonWithTimeout<{ user?: AuthUser }>("/api/me", {
        cache: "no-store"
      });
      if (!response.ok || !json.user) {
        setUser(null);
        return;
      }
      setUser(json.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe, pathname]);

  useEffect(() => {
    setLogoutError(null);
  }, [pathname]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<{ ok?: boolean; error?: { message?: string } }>("/api/auth/logout", {
        method: "POST",
        timeoutMs: 10_000
      });
      if (!response.ok) {
        const apiMessage = typeof json.error?.message === "string" ? json.error.message.trim() : "";
        throw new Error(apiMessage || "ログアウトに失敗しました。時間をおいて再試行してください。");
      }
      setUser(null);
      window.location.href = "/";
    } catch (error) {
      if (error instanceof Error && error.message.trim().length > 0) {
        setLogoutError(error.message);
        return;
      }
      setLogoutError("ログアウトに失敗しました。時間をおいて再試行してください。");
    } finally {
      setLoggingOut(false);
    }
  }

  if (!user) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(pathname || "/")}`}
        className={`tap-target tap-feedback inline-flex items-center rounded-full border font-medium text-paper ${
          compact
            ? "border-ink/20 bg-ink px-3 py-2 text-xs shadow-[0_8px_18px_rgba(23,23,23,0.22)]"
            : "border-coral/40 bg-coral px-4 py-2 shadow-[0_8px_18px_rgba(244,96,54,0.25)]"
        }`}
      >
        ログイン
      </Link>
    );
  }

  if (compact) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={logout}
          disabled={loggingOut}
          aria-busy={loggingOut}
          className="tap-target tap-feedback rounded-full border border-ink/20 bg-ink px-3 py-2 text-xs font-medium text-paper shadow-[0_8px_18px_rgba(23,23,23,0.22)] disabled:opacity-60"
        >
          {loggingOut ? "..." : "ログアウト"}
        </button>
        {logoutError ? <p className="max-w-[16rem] text-right text-[11px] font-medium text-red-600">{logoutError}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Link href="/me" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-4 py-2 font-medium text-ink">
          {user.name}
        </Link>
        <button
          type="button"
          onClick={logout}
          disabled={loggingOut}
          aria-busy={loggingOut}
          className="tap-target tap-feedback rounded-full border border-ink/10 bg-ink px-4 py-2 font-medium text-paper shadow-[0_8px_18px_rgba(23,23,23,0.2)] disabled:opacity-60"
        >
          {loggingOut ? "..." : "ログアウト"}
        </button>
      </div>
      {logoutError ? <p className="max-w-[22rem] text-right text-xs font-medium text-red-600">{logoutError}</p> : null}
    </div>
  );
}
