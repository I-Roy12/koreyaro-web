"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { estimateAdvicePriceYen } from "@/lib/advice/pricing";
import { AdviceType } from "@/lib/advice/types";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { pickApiErrorMessage, resolveCheckoutErrorMessage } from "@/lib/payments/error-message";
import { getPaymentMethodSupport } from "@/lib/payments/methods";
import { CopyTextButton } from "@/components/copy-text-button";
import { FeedbackToast, type FeedbackToastTone } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { ADVICE_PUBLIC_ENABLED } from "@/lib/features/advice-public";

type FormState = {
  type: AdviceType;
  title: string;
  objective: string;
  currentState: string;
  output: string;
  commitmentLevel: number;
  deepMode: boolean;
  priority: boolean;
};

type CheckoutResponse = {
  sessionId?: string;
  checkoutStatus?: "created" | "paid";
  checkoutUrl?: string;
  paymentMethodTypes?: string[];
  error?: { code?: string; message?: string };
};

type PaymentReadinessResponse = {
  payment?: {
    provider?: string;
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

const initialState: FormState = {
  type: "ai",
  title: "募集前に実行リスクを整理したい",
  objective: "2週間でイベントを実行するための課題整理",
  currentState: "協力者候補はいるが、進行計画が曖昧",
  output: "優先タスク5件と最初の1週間アクション",
  commitmentLevel: 8,
  deepMode: false,
  priority: false
};

const DEFAULT_PAYMENT_METHOD_TYPES = ["card", "apple_pay"] as const;
const PAYMENT_PREPARE_ERROR_FALLBACK = "お支払いの準備に失敗しました。";
const PAYMENT_OPEN_ERROR_FALLBACK = "お支払い画面を開けませんでした。";
const RELOAD_ERROR_MESSAGE = "状態を取得できませんでした。";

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

export default function AdviceNewPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialType = searchParams.get("type");
  const projectId = searchParams.get("projectId");
  const normalizedType: AdviceType = initialType === "human" ? "human" : "ai";
  const [state, setState] = useState<FormState>({ ...initialState, type: normalizedType });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [checkoutReady, setCheckoutReady] = useState<{ sessionId: string; checkoutUrl: string } | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [paymentReadinessSnapshot, setPaymentReadinessSnapshot] = useState<{
    provider: string;
    ready: boolean;
    mode: string;
    appUrlValue: string | null;
    paymentMethodTypes: string[];
  } | null>(null);
  const [paymentSetupWarning, setPaymentSetupWarning] = useState<{
    missing: string[];
    mode: string;
    appUrlSource: string | null;
    appUrlIssue: string | null;
    appUrlValue: string | null;
    redacted: boolean;
  } | null>(null);
  const [paymentReadinessLoading, setPaymentReadinessLoading] = useState(true);
  const [paymentReadinessError, setPaymentReadinessError] = useState<string | null>(null);
  const [paymentReloadToken, setPaymentReloadToken] = useState(0);
  const [toast, setToast] = useState<{ message: string; tone: FeedbackToastTone } | null>(null);
  const paymentMethodSupport = useMemo(() => {
    return getPaymentMethodSupport(
      paymentReadinessSnapshot
        ? {
            provider: paymentReadinessSnapshot.provider,
            ready: paymentReadinessSnapshot.ready,
            appUrlValue: paymentReadinessSnapshot.appUrlValue,
            paymentMethodTypes: paymentReadinessSnapshot.paymentMethodTypes
          }
        : null
    );
  }, [paymentReadinessSnapshot]);

  const price = useMemo(
    () =>
      estimateAdvicePriceYen({
        type: state.type,
        priority: state.priority,
        deepMode: state.deepMode
      }),
    [state]
  );
  const checkoutBlockedInProduction = !checkoutReady && paymentSetupWarning?.mode === "production";
  const paymentSetupPreset = paymentSetupWarning?.mode === "production" ? "production" : "development";
  const paymentSetupCardPreset =
    paymentSetupWarning?.mode === "production" || paymentReadinessSnapshot?.mode === "production"
      ? "production"
      : "development";
  const showPaymentSetupCtaFromError = errorMessage?.includes("決済設定が未完了") ?? false;
  const paymentBlockerSummary = useMemo(() => {
    if (!paymentSetupWarning) return null;
    if (paymentSetupWarning.redacted) {
      return "本番の設定詳細はログイン後に確認できます。";
    }

    const parts: string[] = [];
    if (paymentSetupWarning.missing.length > 0) {
      parts.push(`未設定: ${paymentSetupWarning.missing.join(" / ")}`);
    }
    if (paymentSetupWarning.appUrlIssue) {
      const label = toAppUrlIssueLabel(paymentSetupWarning.appUrlIssue);
      if (label) {
        parts.push(`URL状態: ${label}`);
      }
    }

    if (parts.length === 0) {
      return "決済設定の必須項目を確認してください。";
    }
    return parts.join(" / ");
  }, [paymentSetupWarning]);
  const paymentMissingEnvCopyText = useMemo(() => {
    if (!paymentSetupWarning || paymentSetupWarning.redacted) return null;
    if (!Array.isArray(paymentSetupWarning.missing) || paymentSetupWarning.missing.length === 0) return null;
    return paymentSetupWarning.missing.map((key) => `${key}=replace-me`).join("\n");
  }, [paymentSetupWarning]);

  function handleReloadPaymentReadiness() {
    if (paymentReadinessLoading) return;
    setPaymentReloadToken((previous) => previous + 1);
  }

  useEffect(() => {
    let cancelled = false;

    async function loadPaymentReadiness() {
      if (!cancelled) {
        setPaymentReadinessLoading(true);
        setPaymentReadinessError(null);
      }
      try {
        const { response, data: json } = await fetchJsonWithTimeout<PaymentReadinessResponse>("/api/payments/readiness", {
          cache: "no-store",
          timeoutMs: 10_000
        });
        if (!response.ok) {
          throw new Error(RELOAD_ERROR_MESSAGE);
        }
        const normalizedPaymentMethodTypes = resolvePaymentMethodTypes(json.payment?.paymentMethodTypes);
        if (!cancelled) {
          if (json.payment) {
            setPaymentReadinessSnapshot({
              provider: typeof json.payment.provider === "string" ? json.payment.provider : "stripe",
              ready: json.payment.ready === true,
              mode: typeof json.payment.mode === "string" ? json.payment.mode : "development",
              appUrlValue: typeof json.payment.appUrlValue === "string" ? json.payment.appUrlValue : null,
              paymentMethodTypes: normalizedPaymentMethodTypes
            });
          } else {
            setPaymentReadinessSnapshot(null);
          }
        }
        if (json.payment?.ready !== false) {
          if (!cancelled) {
            setPaymentSetupWarning(null);
          }
          return;
        }

        const missing = Array.isArray(json.payment.missing)
          ? json.payment.missing.filter((value): value is string => typeof value === "string")
          : [];

        if (!cancelled) {
          setPaymentSetupWarning({
            missing,
            mode: typeof json.payment.mode === "string" ? json.payment.mode : "development",
            appUrlSource: typeof json.payment.appUrlSource === "string" ? json.payment.appUrlSource : null,
            appUrlIssue: typeof json.payment.appUrlIssue === "string" ? json.payment.appUrlIssue : null,
            appUrlValue: typeof json.payment.appUrlValue === "string" ? json.payment.appUrlValue : null,
            redacted: json.payment.redacted === true
          });
        }
      } catch (error) {
        if (!cancelled) {
          setPaymentReadinessError(error instanceof Error ? error.message : RELOAD_ERROR_MESSAGE);
          setPaymentReadinessSnapshot(null);
        }
      } finally {
        if (!cancelled) {
          setPaymentReadinessLoading(false);
        }
      }
    }

    void loadPaymentReadiness();

    return () => {
      cancelled = true;
    };
  }, [paymentReloadToken]);

  useEffect(() => {
    if (!errorMessage) return;
    setToast({ message: errorMessage, tone: "error" });
  }, [errorMessage]);

  useEffect(() => {
    if (!paymentReadinessError) return;
    setToast({ message: paymentReadinessError, tone: "warning" });
  }, [paymentReadinessError]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutReady) {
      handleOpenCheckout();
      return;
    }
    if (checkoutBlockedInProduction) {
      setErrorMessage("決済設定が未完了です。決済設定チェックを確認してください。");
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setCheckoutReady(null);

    const promptContext = [
      `相談目的: ${state.objective}`,
      `現状: ${state.currentState}`,
      `欲しいアウトプット: ${state.output}`,
      `責任レベル: ${state.commitmentLevel}/10`
    ].join("\n");

    try {
      let targetSessionId = pendingSessionId;
      if (!targetSessionId) {
        const { response: draftResponse, data: draftJson } = await fetchJsonWithTimeout<{ id?: string; error?: { code?: string; message?: string } }>(
          "/api/advice/sessions",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              type: state.type,
              projectId: projectId ?? undefined,
              title: state.title,
              promptContext,
              commitmentLevelSnapshot: state.commitmentLevel,
              deepMode: state.deepMode,
              priority: state.priority,
              priceYen: price
            }),
            timeoutMs: 15_000
          }
        );
        if (!draftResponse.ok || !draftJson.id) {
          if (draftResponse.status === 401 || draftJson.error?.code === "UNAUTHORIZED") {
            router.push(`/login?next=${encodeURIComponent(`/advice/new?type=${state.type}${projectId ? `&projectId=${projectId}` : ""}`)}`);
            return;
          }
          throw new Error("相談の作成に失敗しました。");
        }
        targetSessionId = draftJson.id;
        setPendingSessionId(draftJson.id);
      }

      const { response: checkoutResponse, data: checkoutJson } = await fetchJsonWithTimeout<CheckoutResponse>(
        `/api/advice/sessions/${targetSessionId}/checkout`,
        { method: "POST", timeoutMs: 15_000 }
      );

      if (checkoutResponse.status === 401 || checkoutJson.error?.code === "UNAUTHORIZED") {
        router.push(`/login?next=${encodeURIComponent(`/advice/new?type=${state.type}${projectId ? `&projectId=${projectId}` : ""}`)}`);
        return;
      }
      if (checkoutResponse.status === 404 || checkoutJson.error?.code === "NOT_FOUND") {
        setPendingSessionId(null);
      }
      if (!checkoutResponse.ok) {
        throw new Error(
          resolveCheckoutErrorMessage({
            code: checkoutJson.error?.code,
            message: pickApiErrorMessage(checkoutJson.error?.message),
            fallback: PAYMENT_PREPARE_ERROR_FALLBACK
          })
        );
      }

      setPaymentReadinessSnapshot((previous) => ({
        provider: previous?.provider ?? "stripe",
        ready: true,
        mode: previous?.mode ?? "development",
        appUrlValue: previous?.appUrlValue ?? null,
        paymentMethodTypes: resolvePaymentMethodTypes(checkoutJson.paymentMethodTypes)
      }));

      if (checkoutJson.checkoutStatus === "paid") {
        setPendingSessionId(null);
        router.push(`/advice/${targetSessionId}?payment=success`);
        return;
      }

      if (!checkoutJson.checkoutUrl) {
        throw new Error(PAYMENT_OPEN_ERROR_FALLBACK);
      }

      const resolvedSessionId = checkoutJson.sessionId ?? targetSessionId;
      setPendingSessionId(resolvedSessionId);
      setCheckoutReady({ sessionId: resolvedSessionId, checkoutUrl: checkoutJson.checkoutUrl });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleOpenCheckout() {
    if (!checkoutReady) return;
    window.location.assign(checkoutReady.checkoutUrl);
  }

  function handleCancel() {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/");
  }

  if (!ADVICE_PUBLIC_ENABLED) {
    return (
      <main className="mx-auto max-w-3xl space-y-5">
        <section className="rounded-2xl bg-white p-6 shadow-card">
          <MobileBackButton fallbackHref="/projects" className="mb-4" />
          <h2 className="font-[var(--font-heading)] text-2xl font-semibold">相談機能は現在準備中です</h2>
          <p className="mt-2 text-sm text-ink/70">公開版では、募集・応募・実行ルームの機能を先にご利用いただけます。</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/projects" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper">
              募集を見る
            </Link>
            <Link href="/" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink">
              ホームへ戻る
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <MobileBackButton fallbackHref={projectId ? `/projects/${projectId}` : "/"} className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">相談を開始</h2>
        <p className="mt-2 text-sm text-ink/70">AIまたはアドバイザーから有料で助言を受けて、実行タスクに落とし込みます。</p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, type: "ai" }))}
              className={`tap-target tap-feedback rounded-full px-4 py-2 text-sm font-medium ${
                state.type === "ai" ? "bg-ink text-paper" : "bg-ink/10 text-ink"
              }`}
            >
              AI相談
            </button>
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, type: "human" }))}
              className={`tap-target tap-feedback rounded-full px-4 py-2 text-sm font-medium ${
                state.type === "human" ? "bg-coral text-paper" : "bg-ink/10 text-ink"
              }`}
            >
              アドバイザー相談
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-sm font-medium">相談タイトル</span>
            <input
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={state.title}
              onChange={(event) => setState((prev) => ({ ...prev, title: event.target.value }))}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">相談目的</span>
            <textarea
              className="h-24 w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={state.objective}
              onChange={(event) => setState((prev) => ({ ...prev, objective: event.target.value }))}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">現状</span>
            <textarea
              className="h-24 w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={state.currentState}
              onChange={(event) => setState((prev) => ({ ...prev, currentState: event.target.value }))}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">欲しいアウトプット</span>
            <textarea
              className="h-24 w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={state.output}
              onChange={(event) => setState((prev) => ({ ...prev, output: event.target.value }))}
            />
          </label>

          <div className="rounded-xl bg-paper p-4">
            <p className="text-sm font-medium">制約情報</p>
            <p className="mt-1 text-xs text-ink/75">責任レベル: {state.commitmentLevel}/10 / 締切まで14日 / 予算上限 ¥120,000</p>
          </div>

          <div className="flex flex-wrap gap-3 text-sm">
            {state.type === "ai" ? (
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={state.deepMode}
                  onChange={(event) => setState((prev) => ({ ...prev, deepMode: event.target.checked }))}
                />
                深掘りモード (+¥200)
              </label>
            ) : null}

            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={state.priority}
                onChange={(event) => setState((prev) => ({ ...prev, priority: event.target.checked }))}
              />
              急ぎ対応 (+50%)
            </label>
          </div>

          <div className="rounded-xl border border-ink/15 p-4">
            <p className="text-sm font-medium">料金見積</p>
            <p className="mt-1 text-2xl font-bold">¥{price.toLocaleString("ja-JP")}</p>
            <p className="text-xs text-ink/60">決済後にセッションが開始されます。</p>
          </div>

          <div className="rounded-xl border border-ink/15 bg-paper p-4">
            <p className="text-sm font-medium">利用できる支払い手段</p>
            {paymentReadinessLoading ? (
              <p className="mt-1 text-sm font-semibold text-ink/70">決済状態を確認中...</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {paymentMethodSupport.map((method) => {
                  const statusLabel =
                    method.status === "available" ? "利用可能" : method.status === "setup_required" ? "追加設定が必要" : "未対応";
                  const statusClass =
                    method.status === "available"
                      ? "text-mint"
                      : method.status === "setup_required"
                        ? "text-amber"
                        : "text-ink/70";

                  return (
                    <li key={method.id} className="rounded-lg bg-white px-3 py-2">
                      <p className="text-sm font-semibold text-ink">
                        {toPaymentMethodLabel(method.id === "credit_card" ? "card" : method.id)}:{" "}
                        <span className={statusClass}>{statusLabel}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            {paymentReadinessError ? (
              <p className="mt-2 rounded-lg bg-amber/15 px-2 py-1 text-xs font-semibold text-ink">
                {paymentReadinessError}
              </p>
            ) : null}
            <p className="mt-2 text-xs text-ink/60">決済設定チェック画面で不足項目を確認できます。</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Link
                href={`/payments/setup?preset=${paymentSetupCardPreset}`}
                className="tap-target tap-feedback inline-flex items-center text-xs font-semibold text-mint"
              >
                決済設定チェックを開く
              </Link>
              <button
                type="button"
                onClick={handleReloadPaymentReadiness}
                disabled={paymentReadinessLoading}
                aria-busy={paymentReadinessLoading}
                className="tap-target tap-feedback inline-flex rounded-full bg-ink/10 px-3 py-1 text-xs font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-60"
              >
                {paymentReadinessLoading ? "再取得中..." : "決済状態を再取得"}
              </button>
            </div>
          </div>

          {paymentSetupWarning ? (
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
              {paymentMissingEnvCopyText ? (
                <CopyTextButton
                  value={paymentMissingEnvCopyText}
                  className="tap-target tap-feedback mt-2 inline-flex rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper"
                  label="未設定キーをコピー"
                  doneLabel="コピー済み"
                />
              ) : null}
              {paymentSetupWarning.appUrlIssue ? (
                <p className="mt-1 text-xs font-semibold text-ink">
                  URL状態: {toAppUrlIssueLabel(paymentSetupWarning.appUrlIssue)}
                  {paymentSetupWarning.appUrlValue ? ` (${paymentSetupWarning.appUrlValue})` : ""}
                </p>
              ) : null}
              <p className="mt-1 text-[11px] text-ink/60">
                URL参照元: {paymentSetupWarning.appUrlSource ?? "未設定"}
              </p>
              <Link
                href={`/payments/setup?preset=${paymentSetupPreset}`}
                className="tap-target tap-feedback mt-2 inline-flex items-center text-xs font-semibold text-mint"
              >
                決済設定チェックを見る
              </Link>
            </div>
          ) : null}

          {checkoutReady ? (
            <div className="rounded-xl border border-mint/30 bg-mint/10 p-4">
              <p className="text-sm font-semibold text-ink">購入手続きの準備ができました</p>
              <p className="mt-1 text-xs text-ink/70">手段を確認して、相談購入ページに進んでください。</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={handleOpenCheckout}
                  className="tap-target tap-feedback rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper"
                >
                  相談購入ページを開く
                </button>
                <button
                  type="button"
                  onClick={() => router.push(`/advice/${checkoutReady.sessionId}`)}
                  className="tap-target tap-feedback rounded-full bg-ink/10 px-4 py-3 text-sm font-semibold text-ink"
                >
                  相談ページへ移動
                </button>
              </div>
            </div>
          ) : null}

          {!checkoutReady && pendingSessionId ? (
            <div className="rounded-xl border border-ink/15 bg-paper p-4">
              <p className="text-sm font-semibold text-ink">支払い準備の再試行ができます</p>
              <p className="mt-1 text-xs text-ink/70">
                相談は作成済みです。下のボタンから同じ相談IDで再度「支払い準備へ」を実行できます。
              </p>
              <p className="mt-1 text-[11px] text-ink/60">session: {pendingSessionId}</p>
              <button
                type="button"
                onClick={() => setPendingSessionId(null)}
                className="tap-target tap-feedback mt-2 inline-flex rounded-full bg-ink/10 px-3 py-1 text-xs font-semibold text-ink"
              >
                新しい相談として作り直す
              </button>
            </div>
          ) : null}

          {errorMessage ? (
            <div className="hidden rounded-xl bg-coral/10 px-3 py-2 sm:block">
              <p className="text-sm font-medium text-coral">{errorMessage}</p>
              {showPaymentSetupCtaFromError ? (
                <Link
                  href={`/payments/setup?preset=${paymentSetupCardPreset}`}
                  className="tap-target tap-feedback mt-2 inline-flex items-center text-xs font-semibold text-mint"
                >
                  決済設定チェックを見る
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="mobile-submit-dock flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="submit"
              disabled={isSubmitting || checkoutBlockedInProduction}
              aria-busy={isSubmitting}
              className="tap-target tap-feedback rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? "準備中..."
                : checkoutReady
                  ? "相談購入ページを開く"
                  : checkoutBlockedInProduction
                    ? "決済設定が必要です"
                    : pendingSessionId
                      ? "購入手続きを再試行"
                      : "相談を作成して購入手続きへ"}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="tap-target tap-feedback rounded-full bg-ink/10 px-4 py-3 text-sm font-semibold text-ink"
            >
              キャンセル
            </button>
          </div>
          {paymentBlockerSummary ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-amber">
                現在のブロッカー: {paymentBlockerSummary}{" "}
                <Link href={`/payments/setup?preset=${paymentSetupCardPreset}`} className="underline">
                  決済設定チェックへ
                </Link>
              </p>
              {paymentMissingEnvCopyText ? (
                <CopyTextButton
                  value={paymentMissingEnvCopyText}
                  className="tap-target tap-feedback inline-flex rounded-full bg-amber px-3 py-1 text-[11px] font-semibold text-ink"
                  label="キーコピー"
                  doneLabel="コピー済み"
                />
              ) : null}
            </div>
          ) : null}
          {errorMessage && showPaymentSetupCtaFromError ? (
            <div className="sm:hidden">
              <Link
                href={`/payments/setup?preset=${paymentSetupCardPreset}`}
                className="tap-target tap-feedback inline-flex items-center text-xs font-semibold text-mint"
              >
                決済設定チェックを見る
              </Link>
            </div>
          ) : null}
        </form>
      </section>
      <FeedbackToast
        message={toast?.message ?? null}
        tone={toast?.tone ?? "error"}
        onClose={() => setToast(null)}
      />
    </main>
  );
}
