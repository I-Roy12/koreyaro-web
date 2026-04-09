"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CopyTextButton } from "@/components/copy-text-button";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { buildLaunchEnvTemplate, type LaunchEnvTemplatePreset } from "@/lib/launch/env-template";
import { buildPaymentSetupChecklist } from "@/lib/payments/setup-checklist";
import { getPaymentMethodSupport } from "@/lib/payments/methods";

type PaymentReadinessResponse = {
  payment?: {
    provider?: string;
    ready?: boolean;
    mode?: string;
    redacted?: boolean;
    missing?: string[];
    paymentMethodTypes?: string[];
    appUrlSource?: string | null;
    appUrlIssue?: string | null;
    appUrlValue?: string | null;
  };
};

const REQUIRED_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "NEXT_PUBLIC_APP_URL"] as const;
const RELOAD_ERROR_MESSAGE = "状態を取得できませんでした。";
const UI_WATCHDOG_TIMEOUT_MS = 12_000;
const WATCHDOG_TIMEOUT_MESSAGE = "通信がタイムアウトしました。再取得してください。";

function resolvePreset(value: string | null): LaunchEnvTemplatePreset | null {
  if (value === "production") return "production";
  if (value === "development") return "development";
  return null;
}

function toIssueLabel(issue: string | null | undefined): string {
  if (!issue) return "問題なし";
  if (issue === "MALFORMED") return "URL形式が不正";
  if (issue === "WILDCARD_HOST") return "0.0.0.0 は利用不可";
  if (issue === "LOCALHOST_IN_PRODUCTION") return "本番で localhost は利用不可";
  if (issue === "NON_HTTPS_IN_PRODUCTION") return "本番は https 必須";
  if (issue === "MISSING") return "URL未設定";
  return issue;
}

export default function PaymentSetupPage() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<PaymentReadinessResponse["payment"] | null>(null);
  const [accessOrigin, setAccessOrigin] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  function handleReload() {
    if (loading) return;
    setReloadToken((previous) => previous + 1);
  }

  useEffect(() => {
    let cancelled = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    async function load() {
      setLoading(true);
      setErrorMessage(null);
      watchdogTimer = setTimeout(() => {
        if (cancelled) return;
        setLoading(false);
        setErrorMessage(WATCHDOG_TIMEOUT_MESSAGE);
      }, UI_WATCHDOG_TIMEOUT_MS);
      try {
        const { response, data: json } = await fetchJsonWithTimeout<PaymentReadinessResponse>("/api/payments/readiness", {
          cache: "no-store",
          timeoutMs: 10_000
        });
        if (!response.ok) {
          throw new Error(RELOAD_ERROR_MESSAGE);
        }
        if (!cancelled) {
          setReadiness(json.payment ?? null);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : RELOAD_ERROR_MESSAGE);
        }
      } finally {
        if (watchdogTimer) {
          clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };
  }, [reloadToken]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setAccessOrigin(window.location.origin);
  }, []);

  const missingKeys = useMemo(() => {
    if (!Array.isArray(readiness?.missing)) return [];
    return readiness.missing.filter((value): value is string => typeof value === "string");
  }, [readiness?.missing]);

  const checklist = useMemo(
    () =>
      buildPaymentSetupChecklist(
        readiness
          ? {
              missing: readiness.missing,
              mode: readiness.mode,
              appUrlIssue: readiness.appUrlIssue,
              appUrlValue: readiness.appUrlValue,
              redacted: readiness.redacted
            }
          : null,
        accessOrigin
      ),
    [accessOrigin, readiness]
  );
  const checklistProgressPercent =
    checklist.totalRequired > 0 ? Math.round((checklist.completedRequired / checklist.totalRequired) * 100) : 0;
  const recommendedAppUrl = accessOrigin && checklist.items.some((item) => item.id === "mobile-origin-reachable" && item.ready) ? accessOrigin : null;
  const methodSupport = useMemo(
    () =>
      getPaymentMethodSupport(
        readiness
          ? {
              provider: readiness.provider,
              ready: readiness.ready,
              paymentMethodTypes: readiness.paymentMethodTypes,
              appUrlValue: readiness.appUrlValue
            }
          : null
      ),
    [readiness]
  );
  const applePayStatus = methodSupport.find((method) => method.id === "apple_pay")?.status ?? "unavailable";
  const paypayStatus = methodSupport.find((method) => method.id === "paypay")?.status ?? "unavailable";
  const checkoutPaymentMethodTypes = useMemo(() => {
    if (!Array.isArray(readiness?.paymentMethodTypes)) return ["card"];
    const normalized = readiness.paymentMethodTypes
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim().toLowerCase())
      .filter((value, index, array) => value.length > 0 && array.indexOf(value) === index);

    if (normalized.length === 0) return ["card"];
    if (!normalized.includes("card")) return ["card", ...normalized];
    return normalized;
  }, [readiness?.paymentMethodTypes]);
  const paypayEnabled = checkoutPaymentMethodTypes.includes("paypay");
  const paypayEnvSnippet = "STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES=card,paypay";
  const queryPreset = resolvePreset(searchParams.get("preset"));
  const inferredPreset: LaunchEnvTemplatePreset = readiness?.mode === "production" ? "production" : "development";
  const selectedPreset = queryPreset ?? inferredPreset;
  const selectedPresetLabel = selectedPreset === "production" ? "本番用" : "開発用";
  const launchEnvTemplate = buildLaunchEnvTemplate(selectedPreset);

  return (
    <main className="mx-auto max-w-3xl space-y-5">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <MobileBackButton fallbackHref="/" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">決済設定チェック</h2>
        <p className="mt-2 text-sm text-ink/70">Stripe決済を有効にするための設定状態を確認できます。</p>

        {loading ? <p className="mt-4 text-sm text-ink/70">読み込み中...</p> : null}
        {errorMessage ? <p className="mt-4 rounded-xl bg-coral/10 px-3 py-2 text-sm font-medium text-coral">{errorMessage}</p> : null}
        <button
          type="button"
          onClick={handleReload}
          disabled={loading}
          aria-busy={loading}
          className="tap-target tap-feedback mt-3 rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "再取得中..." : "状態を再取得"}
        </button>

        {!loading && !errorMessage ? (
          <div className="mt-5 space-y-4">
            <div className={`rounded-xl border p-4 ${readiness?.ready ? "border-mint/30 bg-mint/10" : "border-amber/35 bg-amber/10"}`}>
              <p className="text-sm font-semibold text-ink">状態: {readiness?.ready ? "有効" : "未完了"}</p>
              <p className="mt-1 text-xs text-ink/70">mode: {readiness?.mode ?? "unknown"} / provider: {readiness?.provider ?? "stripe"}</p>
              {readiness?.redacted ? (
                <p className="mt-2 text-xs font-semibold text-ink">本番の未ログイン状態では詳細が保護されます。ログイン後に再確認してください。</p>
              ) : null}
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <p className="text-sm font-semibold">必須環境変数</p>
              <ul className="mt-2 space-y-1 text-sm text-ink/80">
                {REQUIRED_KEYS.map((key) => {
                  const missing = missingKeys.includes(key);
                  return (
                    <li key={key} className={missing ? "font-semibold text-coral" : ""}>
                      {missing ? "未設定" : "設定済み"}: {key}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">`.env.local` ひな形（{selectedPresetLabel}）</p>
                <CopyTextButton value={launchEnvTemplate} label="ひな形コピー" doneLabel="コピー済み" />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link
                  href="/payments/setup?preset=production"
                  className={`tap-target tap-feedback inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                    selectedPreset === "production" ? "bg-ink text-paper" : "bg-ink/10 text-ink"
                  }`}
                >
                  本番用
                </Link>
                <Link
                  href="/payments/setup?preset=development"
                  className={`tap-target tap-feedback inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                    selectedPreset === "development" ? "bg-ink text-paper" : "bg-ink/10 text-ink"
                  }`}
                >
                  開発用
                </Link>
              </div>
              <p className="mt-2 text-xs text-ink/70">
                決済設定の未達がある場合は、このひな形を `.env.local` に貼り付けて値を更新してください。
              </p>
              <pre className="mt-2 overflow-x-auto rounded-md bg-paper p-3 text-xs text-ink/80">
                <code>{launchEnvTemplate}</code>
              </pre>
              <Link
                href={`/launch/setup-guide?preset=${selectedPreset}`}
                className="tap-target tap-feedback mt-2 inline-flex items-center text-xs font-semibold text-mint"
              >
                認証/データ設定ガイドも開く
              </Link>
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">ローンチ前チェック</p>
                <p className="text-xs font-semibold text-ink/70">
                  {checklist.completedRequired}/{checklist.totalRequired} 完了
                </p>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className="h-full rounded-full bg-mint transition-all"
                  style={{ width: `${checklistProgressPercent}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-ink/70">
                {checklist.remainingRequired === 0
                  ? "必須項目はすべて満たしています。"
                  : `必須項目が ${checklist.remainingRequired} 件残っています。`}
              </p>
              <ul className="mt-3 space-y-2">
                {checklist.items.map((item) => (
                  <li key={item.id} className="rounded-lg bg-paper px-3 py-2">
                    <p className={`text-sm font-semibold ${item.ready ? "text-ink" : "text-coral"}`}>
                      {item.ready ? "OK" : "未達"}: {item.label}
                      {!item.required ? " (任意)" : ""}
                    </p>
                    <p className="mt-1 text-xs text-ink/70">{item.hint}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <p className="text-sm font-semibold">アプリURL</p>
              <p className="mt-1 text-sm text-ink/80">参照元: {readiness?.appUrlSource ?? "未設定"}</p>
              <p className="mt-1 break-all text-sm text-ink/80">値: {readiness?.appUrlValue ?? "未設定"}</p>
              <p className="mt-1 text-sm text-ink/80">判定: {toIssueLabel(readiness?.appUrlIssue)}</p>
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <p className="text-sm font-semibold">この端末で開いているURL</p>
              <p className="mt-1 break-all text-sm text-ink/80">{accessOrigin ?? "取得中..."}</p>
              <p className="mt-2 text-xs text-ink/70">
                {recommendedAppUrl
                  ? `ローカル実機確認時は NEXT_PUBLIC_APP_URL に ${recommendedAppUrl} を設定すると導線エラーを避けやすくなります。`
                  : "localhost / 0.0.0.0 でアクセス中です。スマホ実機確認はPCのLAN IPで開いたURLを設定してください。"}
              </p>
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <p className="text-sm font-semibold">対応予定の支払い方法</p>
              <ul className="mt-2 space-y-2">
                {methodSupport.map((method) => {
                  const statusLabel =
                    method.status === "available" ? "利用可能" : method.status === "setup_required" ? "追加設定が必要" : "未対応";
                  const statusClass =
                    method.status === "available"
                      ? "text-mint"
                      : method.status === "setup_required"
                        ? "text-amber"
                        : "text-ink/70";

                  return (
                    <li key={method.id} className="rounded-lg bg-paper px-3 py-2">
                      <p className="text-sm font-semibold text-ink">
                        {method.label}: <span className={statusClass}>{statusLabel}</span>
                      </p>
                      <p className="mt-1 text-xs text-ink/70">{method.description}</p>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <p className="text-sm font-semibold">Apple Pay 有効化手順</p>
              {applePayStatus === "setup_required" ? (
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink/80">
                  <li>Stripeダッシュボードの Payment Method で Apple Pay を有効化</li>
                  <li>ドメイン検証に本番URLを登録（https 必須）</li>
                  <li>Safari (iPhone) で Checkout 画面を開いて表示確認</li>
                </ol>
              ) : (
                <p className="mt-2 text-sm text-ink/70">
                  まずは Stripe 設定完了と https 公開URL設定を行ってください。完了後に手順が有効になります。
                </p>
              )}
            </div>

            <div className="rounded-xl border border-ink/15 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">PayPay 有効化</p>
                <CopyTextButton value={paypayEnvSnippet} label="設定行をコピー" doneLabel="コピー済み" />
              </div>
              <p className="mt-1 text-xs text-ink/70">
                現在の状態:{" "}
                <span className={paypayStatus === "available" ? "font-semibold text-mint" : "font-semibold text-amber"}>
                  {paypayEnabled ? "有効" : "未有効化"}
                </span>
              </p>
              <p className="mt-1 text-xs text-ink/70">
                現在の設定値: {checkoutPaymentMethodTypes.join(",")}
              </p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink/80">
                <li>`.env.local` に下記を設定</li>
                <li>開発サーバーを再起動</li>
                <li>このページを再読み込みして「利用可能」表示を確認</li>
              </ol>
              <pre className="mt-2 overflow-x-auto rounded-md bg-paper p-3 text-xs text-ink/80">
                <code>{paypayEnvSnippet}</code>
              </pre>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link href="/advice/new" className="tap-target tap-feedback rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper">
                相談作成へ戻る
              </Link>
              <Link href="/launch/readiness" className="tap-target tap-feedback rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink">
                全体ローンチチェックへ
              </Link>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="tap-target tap-feedback rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink"
              >
                再読み込み
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
