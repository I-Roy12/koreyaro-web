"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { FeedbackToast, type FeedbackToastTone } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";

type Mode = "login" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNextPath = searchParams.get("next") || "/";
  const nextPath = rawNextPath.startsWith("/") ? rawNextPath : "/";

  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("demo@koreyaro.app");
  const [password, setPassword] = useState("demo1234");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: FeedbackToastTone } | null>(null);

  const title = useMemo(() => (mode === "login" ? "ログイン" : "アカウント作成"), [mode]);
  const isFormInvalid = useMemo(() => {
    if (!email.trim() || !password.trim()) return true;
    if (mode === "signup" && !name.trim()) return true;
    return false;
  }, [email, mode, name, password]);

  useEffect(() => {
    let cancelled = false;

    async function checkLogin() {
      try {
        const { response } = await fetchJsonWithTimeout<{ user?: { id?: string } | null }>("/api/me", {
          cache: "no-store",
          timeoutMs: 10_000
        });
        if (!cancelled && response.ok) {
          router.replace(nextPath);
        }
      } catch {
        // ignore
      }
    }

    void checkLogin();

    return () => {
      cancelled = true;
    };
  }, [nextPath, router]);

  useEffect(() => {
    if (!errorMessage) return;
    setToast({ message: errorMessage, tone: "error" });
  }, [errorMessage]);

  async function authenticate(targetMode: Mode, payload: { name?: string; email: string; password: string }) {
    if (isSubmitting) return;
    if (!payload.email.trim() || !payload.password.trim()) {
      setErrorMessage("メールアドレスとパスワードを入力してください。");
      return;
    }
    if (targetMode === "signup" && !payload.name?.trim()) {
      setErrorMessage("表示名を入力してください。");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const endpoint = targetMode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body =
        targetMode === "login"
          ? { email: payload.email.trim(), password: payload.password.trim() }
          : { name: payload.name?.trim(), email: payload.email.trim(), password: payload.password.trim() };

      const { response, data: json } = await fetchJsonWithTimeout<{ error?: { message?: string } }>(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        timeoutMs: 10_000
      });

      if (!response.ok) {
        throw new Error(json.error?.message ?? "認証に失敗しました");
      }

      window.location.assign(nextPath);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await authenticate(mode, { name, email, password });
  }

  return (
    <main className="mx-auto max-w-md space-y-4 sm:space-y-5">
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <MobileBackButton fallbackHref="/" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-ink/70">ログインすると募集投稿・参加申込み・チャット機能が利用できます。</p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMessage(null);
            }}
            disabled={isSubmitting}
            className={`tap-target tap-feedback rounded-full px-4 py-2 text-sm font-semibold ${mode === "login" ? "bg-ink text-paper" : "bg-ink/10 text-ink"}`}
          >
            ログイン
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setErrorMessage(null);
            }}
            disabled={isSubmitting}
            className={`tap-target tap-feedback rounded-full px-4 py-2 text-sm font-semibold ${mode === "signup" ? "bg-ink text-paper" : "bg-ink/10 text-ink"}`}
          >
            新規登録
          </button>
        </div>

        <form className="mt-5 space-y-3" onSubmit={submit}>
          {mode === "signup" ? (
            <label className="block space-y-1">
              <span className="text-sm font-medium">表示名</span>
              <input
                className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例: Taro"
                disabled={isSubmitting}
              />
            </label>
          ) : null}

          <label className="block space-y-1">
            <span className="text-sm font-medium">メールアドレス</span>
            <input
              type="email"
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">パスワード</span>
            <input
              type="password"
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isSubmitting}
            />
          </label>

          {errorMessage ? (
            <p aria-live="polite" className="rounded-xl bg-coral/10 p-2 text-sm font-medium text-coral">
              {errorMessage}
            </p>
          ) : null}

          <div className="mobile-submit-dock">
            <button
              type="submit"
              disabled={isSubmitting || isFormInvalid}
              aria-busy={isSubmitting}
              className="tap-target tap-feedback w-full rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (mode === "login" ? "ログイン中..." : "登録中...") : title}
            </button>
          </div>
        </form>

        <Link href="/" className="tap-target tap-feedback mt-3 inline-flex items-center text-sm font-medium text-mint">
          ホームへ戻る
        </Link>
      </section>
      <FeedbackToast
        message={toast?.message ?? null}
        tone={toast?.tone ?? "error"}
        onClose={() => setToast(null)}
      />
    </main>
  );
}
