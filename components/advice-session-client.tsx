"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { CopyTextButton } from "@/components/copy-text-button";
import { FeedbackToast } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { AdviceSession } from "@/lib/advice/types";
import { pickApiErrorMessage, resolveCheckoutErrorMessage } from "@/lib/payments/error-message";

type AdviceSessionClientProps = {
  sessionId: string;
  initialSession?: AdviceSession | null;
};

type TaskSuggestion = {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  dueInDays: number;
};

type ReviewForm = {
  rating: number;
  usefulnessScore: number;
  commitmentAlignmentScore: number;
  comment: string;
};

type CheckoutResponse = {
  checkoutStatus?: "created" | "paid";
  checkoutUrl?: string;
  paymentMethodTypes?: string[];
  error?: { code?: string; message?: string };
};

type PaymentReadinessResponse = {
  payment?: {
    ready?: boolean;
    missing?: string[];
    mode?: string;
    paymentMethodTypes?: string[];
    appUrlSource?: string | null;
    appUrlIssue?: string | null;
    appUrlValue?: string | null;
    redacted?: boolean;
  };
};

type ApiErrorResponse = {
  error?: { code?: string; message?: string };
};

type TaskizeResponse = {
  tasks?: TaskSuggestion[];
  error?: { code?: string; message?: string };
};

const initialReview: ReviewForm = {
  rating: 5,
  usefulnessScore: 5,
  commitmentAlignmentScore: 5,
  comment: ""
};

const DEFAULT_PAYMENT_METHOD_TYPES = ["card", "apple_pay", "paypay"] as const;
const PAYMENT_PREPARE_ERROR_FALLBACK = "お支払いの準備に失敗しました。時間をおいてもう一度お試しください。";
const PAYMENT_OPEN_ERROR_FALLBACK = "お支払い画面を開けませんでした。もう一度お試しください。";
const RELOAD_ERROR_MESSAGE = "決済状態を取得できませんでした。時間をおいて再試行してください。";

function resolvePaymentMethodTypes(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_PAYMENT_METHOD_TYPES];

  const normalized = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().toLowerCase())
    .filter((item, index, array) => item.length > 0 && array.indexOf(item) === index);

  if (normalized.length === 0) return [...DEFAULT_PAYMENT_METHOD_TYPES];
  if (normalized.includes("card") && !normalized.includes("apple_pay")) {
    return [...normalized, "apple_pay"];
  }
  return normalized;
}

function toPaymentMethodLabel(type: string): string {
  if (type === "card") return "クレジットカード";
  if (type === "apple_pay") return "Apple Pay";
  if (type === "paypay") return "PayPay";
  return type;
}

function toAppUrlIssueLabel(issue: string | null): string | null {
  if (!issue) return null;
  if (issue === "MALFORMED") return "URL形式が不正";
  if (issue === "WILDCARD_HOST") return "0.0.0.0 は利用不可";
  if (issue === "LOCALHOST_IN_PRODUCTION") return "本番で localhost は利用不可";
  if (issue === "NON_HTTPS_IN_PRODUCTION") return "本番は https 必須";
  return issue;
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(iso));
}

export function AdviceSessionClient({ sessionId, initialSession = null }: AdviceSessionClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paymentQuery = searchParams.get("payment");
  const hasInitialSession = initialSession?.id === sessionId;
  const [session, setSession] = useState<AdviceSession | null>(hasInitialSession ? initialSession : null);
  const [loading, setLoading] = useState(!hasInitialSession);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [messageBody, setMessageBody] = useState("");
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewForm, setReviewForm] = useState<ReviewForm>(initialReview);
  const [taskizing, setTaskizing] = useState(false);
  const [taskSuggestions, setTaskSuggestions] = useState<TaskSuggestion[]>([]);
  const [retryingCheckout, setRetryingCheckout] = useState(false);
  const [paymentMethodTypes, setPaymentMethodTypes] = useState<string[]>([]);
  const [paymentSetupWarning, setPaymentSetupWarning] = useState<{
    missing: string[];
    mode: string;
    appUrlSource: string | null;
    appUrlIssue: string | null;
    appUrlValue: string | null;
    redacted: boolean;
  } | null>(null);
  const [paymentReadinessLoading, setPaymentReadinessLoading] = useState(false);
  const [paymentReadinessError, setPaymentReadinessError] = useState<string | null>(null);
  const [paymentReloadToken, setPaymentReloadToken] = useState(0);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<
        AdviceSession | { error?: { code?: string; message?: string } }
      >(`/api/advice/sessions/${sessionId}`, { cache: "no-store", timeoutMs: 10_000 });
      if (!response.ok) {
        const apiError = (json as { error?: { code?: string; message?: string } }).error;
        if (response.status === 401 || apiError?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/advice/${sessionId}`)}`);
          return;
        }
        throw new Error((json as { error?: { message?: string } }).error?.message ?? "セッション取得に失敗しました");
      }

      setSession(json as AdviceSession);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setLoading(false);
    }
  }, [router, sessionId]);

  useEffect(() => {
    if (hasInitialSession) {
      setSession(initialSession);
      setLoading(false);
      return;
    }
    void loadSession();
  }, [hasInitialSession, initialSession, loadSession]);

  const loadPaymentReadiness = useCallback(async () => {
    setPaymentReadinessLoading(true);
    setPaymentReadinessError(null);
    try {
      const { response, data: json } = await fetchJsonWithTimeout<PaymentReadinessResponse>("/api/payments/readiness", {
        cache: "no-store",
        timeoutMs: 10_000
      });
      if (!response.ok) {
        throw new Error(RELOAD_ERROR_MESSAGE);
      }
      setPaymentMethodTypes(resolvePaymentMethodTypes(json.payment?.paymentMethodTypes));
      if (json.payment?.ready !== false) {
        setPaymentSetupWarning(null);
        return;
      }

      const missing = Array.isArray(json.payment.missing)
        ? json.payment.missing.filter((value): value is string => typeof value === "string")
        : [];

      setPaymentSetupWarning({
        missing,
        mode: typeof json.payment.mode === "string" ? json.payment.mode : "development",
        appUrlSource: typeof json.payment.appUrlSource === "string" ? json.payment.appUrlSource : null,
        appUrlIssue: typeof json.payment.appUrlIssue === "string" ? json.payment.appUrlIssue : null,
        appUrlValue: typeof json.payment.appUrlValue === "string" ? json.payment.appUrlValue : null,
        redacted: json.payment.redacted === true
      });
    } catch (error) {
      setPaymentReadinessError(error instanceof Error && error.message.trim() ? error.message : RELOAD_ERROR_MESSAGE);
    } finally {
      setPaymentReadinessLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadPaymentReadiness();
      if (cancelled) return;
    })();

    return () => {
      cancelled = true;
    };
  }, [loadPaymentReadiness, paymentReloadToken]);

  const canSend = useMemo(() => !!session && session.status !== "closed", [session]);
  const paymentMethodLabels = useMemo(
    () => paymentMethodTypes.map((type) => toPaymentMethodLabel(type)).join(" / "),
    [paymentMethodTypes]
  );
  const checkoutBlockedInProduction = paymentSetupWarning?.mode === "production";
  const paymentSetupPreset = paymentSetupWarning?.mode === "production" ? "production" : "development";
  const showPaymentSetupCtaFromError = errorMessage?.includes("決済設定が未完了") ?? false;
  const paymentMissingEnvCopyText = useMemo(() => {
    if (!paymentSetupWarning || paymentSetupWarning.redacted) return null;
    if (!Array.isArray(paymentSetupWarning.missing) || paymentSetupWarning.missing.length === 0) return null;
    return paymentSetupWarning.missing.map((key) => `${key}=replace-me`).join("\n");
  }, [paymentSetupWarning]);

  function handleReloadPaymentReadiness() {
    if (paymentReadinessLoading) return;
    setPaymentReloadToken((previous) => previous + 1);
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend || sending) return;

    const message = messageBody.trim();
    if (!message) return;

    setSending(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/advice/sessions/${sessionId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: message }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/advice/${sessionId}`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "メッセージ送信に失敗しました");
      }

      setMessageBody("");
      await loadSession();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setSending(false);
    }
  }

  async function handleClose() {
    if (!session || session.status === "closed" || closing) return;

    setClosing(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/advice/sessions/${sessionId}/close`, {
        method: "POST",
        timeoutMs: 15_000
      });
      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/advice/${sessionId}`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "セッション終了に失敗しました");
      }

      await loadSession();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setClosing(false);
    }
  }

  async function handleReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || reviewing) return;

    setReviewing(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/advice/sessions/${sessionId}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(reviewForm),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/advice/${sessionId}`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "レビュー投稿に失敗しました");
      }

      await loadSession();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setReviewing(false);
    }
  }

  async function handleTaskize() {
    if (taskizing) return;
    setTaskizing(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<TaskizeResponse>(`/api/advice/sessions/${sessionId}/taskize`, {
        method: "POST",
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/advice/${sessionId}`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "タスク化に失敗しました");
      }

      setTaskSuggestions(Array.isArray(json.tasks) ? json.tasks : []);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setTaskizing(false);
    }
  }

  async function handleResumeCheckout() {
    if (retryingCheckout) return;

    setRetryingCheckout(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<CheckoutResponse>(
        `/api/advice/sessions/${sessionId}/checkout`,
        { method: "POST", timeoutMs: 15_000 }
      );

      if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
        router.push(`/login?next=${encodeURIComponent(`/advice/${sessionId}`)}`);
        return;
      }

      if (!response.ok) {
        throw new Error(
          resolveCheckoutErrorMessage({
            code: json.error?.code,
            message: pickApiErrorMessage(json.error?.message),
            fallback: PAYMENT_PREPARE_ERROR_FALLBACK
          })
        );
      }

      setPaymentMethodTypes(resolvePaymentMethodTypes(json.paymentMethodTypes));

      if (json.checkoutStatus === "paid") {
        router.replace(`/advice/${sessionId}`);
        await loadSession();
        return;
      }

      if (!json.checkoutUrl) {
        throw new Error(PAYMENT_OPEN_ERROR_FALLBACK);
      }

      window.location.assign(json.checkoutUrl);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setRetryingCheckout(false);
    }
  }

  if (loading) {
    return <main className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-card">読み込み中...</main>;
  }

  if (!session) {
    return (
      <main className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-card">
        <p className="text-sm font-medium text-coral">{errorMessage ?? "セッションが見つかりません"}</p>
        <button
          type="button"
          onClick={() => void loadSession()}
          className="tap-target tap-feedback mt-3 rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink"
        >
          再試行
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1.4fr_1fr]">
      <section className="space-y-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <MobileBackButton fallbackHref={session.projectId ? `/projects/${session.projectId}` : "/"} className="mb-3" />
            <p className="text-xs font-medium text-ink/60">セッションID: {session.id}</p>
            <h2 className="font-[var(--font-heading)] text-2xl font-semibold">
              {session.type === "ai" ? "AI相談セッション" : "アドバイザー相談セッション"}
            </h2>
            <p className="mt-1 text-sm text-ink/70">ステータス: {session.status}</p>
          </div>
          <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold text-paper">料金 ¥{session.priceYen.toLocaleString("ja-JP")}</span>
        </div>

        {paymentQuery === "cancel" ? (
          <div className="rounded-xl border border-coral/30 bg-coral/10 p-4">
            <p className="text-sm font-semibold text-ink">支払いはキャンセルされました</p>
            <p className="mt-1 text-xs text-ink/70">相談内容は保存されています。下のボタンからすぐに再開できます。</p>
            {paymentMethodLabels ? <p className="mt-1 text-xs text-ink/70">利用できる手段: {paymentMethodLabels}</p> : null}
            <button
              type="button"
              onClick={handleResumeCheckout}
              disabled={retryingCheckout || checkoutBlockedInProduction}
              aria-busy={retryingCheckout}
              className="tap-target tap-feedback mt-3 rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {retryingCheckout ? "準備中..." : checkoutBlockedInProduction ? "決済設定が必要です" : "もう一度支払いに進む"}
            </button>
          </div>
        ) : null}

        {paymentSetupWarning && (paymentQuery === "cancel" || session.status === "awaiting_payment") ? (
          <div className="rounded-xl border border-amber/35 bg-amber/10 p-4">
            <p className="text-sm font-semibold text-ink">決済設定が未完了です</p>
            <p className="mt-1 text-xs text-ink/75">
              {paymentSetupWarning.mode === "production"
                ? "この状態では本番決済を開始できません。以下の環境変数を設定してください。"
                : "開発中は擬似決済で進められます。本番化前に以下の環境変数を設定してください。"}
            </p>
            <p className="mt-2 rounded-lg bg-paper px-2 py-1 text-xs font-semibold text-ink">
              {paymentSetupWarning.missing.length > 0
                ? paymentSetupWarning.missing.join(" / ")
                : paymentSetupWarning.redacted
                  ? "詳細はログイン後に表示されます"
                  : "必要な環境変数を確認してください"}
            </p>
            {paymentSetupWarning.appUrlIssue ? (
              <p className="mt-1 text-xs font-semibold text-ink">
                URL状態: {toAppUrlIssueLabel(paymentSetupWarning.appUrlIssue)}
                {paymentSetupWarning.appUrlValue ? ` (${paymentSetupWarning.appUrlValue})` : ""}
              </p>
            ) : null}
            <p className="mt-1 text-[11px] text-ink/60">URL参照元: {paymentSetupWarning.appUrlSource ?? "未設定"}</p>
            {paymentMissingEnvCopyText ? (
              <CopyTextButton value={paymentMissingEnvCopyText} className="mt-2 inline-flex rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-paper" />
            ) : null}
            <Link
              href={`/payments/setup?preset=${paymentSetupPreset}`}
              className="tap-target tap-feedback mt-2 inline-flex items-center text-xs font-semibold text-mint"
            >
              決済設定チェックを見る
            </Link>
          </div>
        ) : null}
        {paymentReadinessError && (paymentQuery === "cancel" || session.status === "awaiting_payment") ? (
          <div className="rounded-xl border border-coral/30 bg-coral/10 p-4">
            <p className="text-sm font-semibold text-ink">決済状態の取得に失敗しました</p>
            <p className="mt-1 text-xs text-ink/75">{paymentReadinessError}</p>
            <button
              type="button"
              onClick={handleReloadPaymentReadiness}
              disabled={paymentReadinessLoading}
              aria-busy={paymentReadinessLoading}
              className="tap-target tap-feedback mt-2 inline-flex rounded-full bg-ink px-3 py-2 text-xs font-semibold text-paper disabled:opacity-60"
            >
              {paymentReadinessLoading ? "再取得中..." : "決済状態を再取得"}
            </button>
          </div>
        ) : null}

        <div className="space-y-3 rounded-xl bg-paper p-4">
          {session.messages.length === 0 ? (
            <p className="text-sm text-ink/70">メッセージはまだありません。</p>
          ) : (
            session.messages.map((message) => (
              <div
                key={message.id}
                className={`max-w-xl rounded-xl p-3 text-sm ${
                  message.role === "requester" ? "ml-auto bg-ink text-paper" : "bg-white text-ink"
                }`}
              >
                <p>{message.body}</p>
                <p className={`mt-1 text-[11px] ${message.role === "requester" ? "text-paper/70" : "text-ink/60"}`}>
                  {formatTime(message.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>

        <form className="mobile-submit-dock flex flex-col gap-2 sm:flex-row" onSubmit={handleSend}>
          <input
            className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
            value={messageBody}
            onChange={(event) => setMessageBody(event.target.value)}
            placeholder={session.status === "closed" ? "終了済みセッションです" : "追加質問を入力"}
            disabled={!canSend || sending}
          />
          <button
            type="submit"
            className="tap-target tap-feedback rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            disabled={!canSend || sending}
            aria-busy={sending}
          >
            {sending ? "送信中..." : "送信"}
          </button>
        </form>

        {errorMessage ? (
          <div className="hidden rounded-xl bg-coral/10 px-3 py-2 sm:block">
            <p className="text-sm font-medium text-coral">{errorMessage}</p>
            {showPaymentSetupCtaFromError ? (
              <Link
                href={`/payments/setup?preset=${paymentSetupPreset}`}
                className="tap-target tap-feedback mt-2 inline-flex items-center text-xs font-semibold text-mint"
              >
                決済設定チェックを見る
              </Link>
            ) : null}
          </div>
        ) : null}
        <div className="sm:hidden">
          <FeedbackToast message={errorMessage} tone="error" onClose={() => setErrorMessage(null)} />
          {errorMessage && showPaymentSetupCtaFromError ? (
            <Link
              href={`/payments/setup?preset=${paymentSetupPreset}`}
              className="tap-target tap-feedback mt-2 inline-flex items-center text-xs font-semibold text-mint"
            >
              決済設定チェックを見る
            </Link>
          ) : null}
        </div>
      </section>

      <aside className="space-y-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <h3 className="font-[var(--font-heading)] text-xl font-semibold">アクション</h3>
        <button
          type="button"
          onClick={handleTaskize}
          disabled={taskizing}
          aria-busy={taskizing}
          className="tap-target tap-feedback w-full rounded-full bg-coral px-4 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
        >
          {taskizing ? "タスク化中..." : "回答をタスク化する"}
        </button>
        <button
          type="button"
          onClick={handleClose}
          disabled={session.status === "closed" || closing}
          aria-busy={closing}
          className="tap-target tap-feedback w-full rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
        >
          {closing ? "終了処理中..." : session.status === "closed" ? "相談は終了済み" : "この相談を終了"}
        </button>

        <form className="space-y-2 rounded-xl border border-ink/15 p-3" onSubmit={handleReview}>
          <p className="text-sm font-semibold">レビュー投稿</p>
          <label className="block text-xs">
            総合評価
            <input
              type="number"
              min={1}
              max={5}
              value={reviewForm.rating}
              onChange={(event) => setReviewForm((prev) => ({ ...prev, rating: Number(event.target.value) }))}
              className="mt-1 w-full rounded border border-ink/20 px-2 py-1 text-base sm:text-sm"
            />
          </label>
          <label className="block text-xs">
            実用性
            <input
              type="number"
              min={1}
              max={5}
              value={reviewForm.usefulnessScore}
              onChange={(event) => setReviewForm((prev) => ({ ...prev, usefulnessScore: Number(event.target.value) }))}
              className="mt-1 w-full rounded border border-ink/20 px-2 py-1 text-base sm:text-sm"
            />
          </label>
          <label className="block text-xs">
            責任レベル整合性
            <input
              type="number"
              min={1}
              max={5}
              value={reviewForm.commitmentAlignmentScore}
              onChange={(event) =>
                setReviewForm((prev) => ({ ...prev, commitmentAlignmentScore: Number(event.target.value) }))
              }
              className="mt-1 w-full rounded border border-ink/20 px-2 py-1 text-base sm:text-sm"
            />
          </label>
          <label className="block text-xs">
            コメント
            <textarea
              value={reviewForm.comment}
              onChange={(event) => setReviewForm((prev) => ({ ...prev, comment: event.target.value }))}
              className="mt-1 h-16 w-full rounded border border-ink/20 px-2 py-1 text-base sm:text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={reviewing}
            aria-busy={reviewing}
            className="tap-target tap-feedback w-full rounded-full bg-mint px-4 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            {reviewing ? "投稿中..." : session.review ? "レビューを更新" : "レビューを投稿"}
          </button>
          {session.review ? (
            <p className="text-xs text-ink/70">投稿済み: 総合{session.review.rating}/5 ({formatTime(session.review.createdAt)})</p>
          ) : null}
        </form>

        {taskSuggestions.length > 0 ? (
          <section className="space-y-2 rounded-xl border border-ink/15 p-3">
            <p className="text-sm font-semibold">生成タスク案</p>
            <ul className="space-y-2 text-sm">
              {taskSuggestions.map((task) => (
                <li key={task.id} className="rounded-lg bg-paper px-2 py-2">
                  <p className="font-medium">{task.title}</p>
                  <p className="text-xs text-ink/70">
                    優先度: {task.priority} / 期限目安: {task.dueInDays}日以内
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Link
          href={session.projectId ? `/projects/${session.projectId}` : "/"}
          className="tap-target tap-feedback inline-flex items-center text-sm font-medium text-mint"
        >
          プロジェクトに戻る
        </Link>
      </aside>
    </main>
  );
}
