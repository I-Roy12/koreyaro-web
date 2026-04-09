"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { collectRequiredLaunchBlockers, getLaunchSectionFixAction, summarizeLaunchBlockers } from "@/lib/launch/blockers";
import { MANUAL_LAUNCH_CHECKLIST } from "@/lib/launch/manual-checklist";

type LaunchReadinessItem = {
  id: string;
  label: string;
  ready: boolean;
  required?: boolean;
  hint?: string;
};

type LaunchReadinessSection = {
  id: string;
  label: string;
  ready: boolean;
  items?: LaunchReadinessItem[];
};

type LaunchReadinessResponse = {
  launch?: {
    mode?: string;
    ready?: boolean;
    requiredTotal?: number;
    requiredCompleted?: number;
    requiredRemaining?: number;
    redacted?: boolean;
    sections?: LaunchReadinessSection[];
  };
};

type HealthResponse = {
  health?: {
    status?: "ok" | "degraded";
    mode?: string;
    timestamp?: string;
    launchReady?: boolean;
    requiredRemaining?: number;
  };
};

const RELOAD_ERROR_MESSAGE = "状態を取得できませんでした。";
const UI_TIMEOUT_MS = 12_000;
const UI_TIMEOUT_ERROR_MESSAGE =
  "読み込みがタイムアウトしました。通信環境を確認して「状態を再取得」を押してください。";

function formatTimestamp(value: string | undefined): string {
  if (!value) return "未取得";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未取得";
  return date.toLocaleString("ja-JP");
}

export default function LaunchReadinessPage() {
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [launch, setLaunch] = useState<LaunchReadinessResponse["launch"] | null>(null);
  const [health, setHealth] = useState<HealthResponse["health"] | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  function handleReload() {
    if (loading) return;
    setReloadToken((previous) => previous + 1);
  }

  useEffect(() => {
    let cancelled = false;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      if (cancelled) return;
      timedOut = true;
      setLoading(false);
      setErrorMessage(UI_TIMEOUT_ERROR_MESSAGE);
      setHealthError(null);
    }, UI_TIMEOUT_MS);

    async function load() {
      setLoading(true);
      setErrorMessage(null);
      setHealthError(null);
      try {
        const { response: launchResponse, data: json } = await fetchJsonWithTimeout<LaunchReadinessResponse>("/api/launch/readiness", {
          cache: "no-store",
          timeoutMs: 10_000
        });
        if (cancelled || timedOut) return;
        if (!launchResponse.ok) {
          throw new Error(RELOAD_ERROR_MESSAGE);
        }
        if (!cancelled) {
          setLaunch(json.launch ?? null);
        }

        try {
          const { response: healthResponse, data: healthJson } = await fetchJsonWithTimeout<HealthResponse>("/api/health", {
            cache: "no-store",
            timeoutMs: 10_000
          });
          if (cancelled || timedOut) return;
          if (!healthResponse.ok) {
            throw new Error(RELOAD_ERROR_MESSAGE);
          }
          if (!cancelled) {
            setHealth(healthJson.health ?? null);
          }
        } catch (healthFetchError) {
          if (!cancelled && !timedOut) {
            setHealth(null);
            setHealthError(healthFetchError instanceof Error ? healthFetchError.message : RELOAD_ERROR_MESSAGE);
          }
        }
      } catch (error) {
        if (!cancelled && !timedOut) {
          setErrorMessage(error instanceof Error ? error.message : RELOAD_ERROR_MESSAGE);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (!cancelled && !timedOut) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const progressPercent = useMemo(() => {
    const total = launch?.requiredTotal ?? 0;
    if (total <= 0) return 0;
    const done = launch?.requiredCompleted ?? 0;
    return Math.round((done / total) * 100);
  }, [launch?.requiredCompleted, launch?.requiredTotal]);
  const requiredBlockers = useMemo(() => collectRequiredLaunchBlockers(launch), [launch]);
  const blockerSummary = useMemo(() => summarizeLaunchBlockers(requiredBlockers), [requiredBlockers]);
  const topBlockers = requiredBlockers.slice(0, 5);
  const manualChecklistTotal = useMemo(
    () => MANUAL_LAUNCH_CHECKLIST.reduce((sum, section) => sum + section.items.length, 0),
    []
  );

  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <MobileBackButton fallbackHref="/" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">ローンチ準備チェック</h2>
        <p className="mt-2 text-sm text-ink/70">決済・認証・データ接続の必須設定をまとめて確認できます。</p>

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
            <div className={`rounded-xl border p-4 ${launch?.ready ? "border-mint/30 bg-mint/10" : "border-amber/35 bg-amber/10"}`}>
              <p className="text-sm font-semibold text-ink">状態: {launch?.ready ? "ローンチ可能" : "未完了"}</p>
              <p className="mt-1 text-xs text-ink/70">mode: {launch?.mode ?? "unknown"}</p>
              <p className="mt-1 text-xs text-ink/70">
                必須項目: {launch?.requiredCompleted ?? 0}/{launch?.requiredTotal ?? 0}
              </p>
              {launch?.redacted ? (
                <p className="mt-2 text-xs font-semibold text-ink">本番の未ログイン状態では詳細が保護されます。ログイン後に確認してください。</p>
              ) : null}
            </div>

            <div
              className={`rounded-xl border p-4 ${
                health?.status === "ok" ? "border-mint/30 bg-mint/10" : "border-amber/35 bg-amber/10"
              }`}
            >
              <p className="text-sm font-semibold text-ink">
                稼働監視: {health?.status === "ok" ? "正常" : health?.status === "degraded" ? "要対応" : "取得失敗"}
              </p>
              <p className="mt-1 text-xs text-ink/70">最終確認: {formatTimestamp(health?.timestamp)}</p>
              {health ? (
                <p className="mt-1 text-xs text-ink/70">残り必須項目: {health.requiredRemaining ?? 0}</p>
              ) : null}
              {healthError ? <p className="mt-2 text-xs font-semibold text-coral">{healthError}</p> : null}
            </div>

            {launch?.requiredRemaining && launch.requiredRemaining > 0 ? (
              <div className="rounded-xl border border-coral/30 bg-coral/10 p-4">
                <p className="text-sm font-semibold text-coral">優先対応項目: {launch.requiredRemaining} 件</p>
                {launch.redacted ? (
                  <p className="mt-1 text-xs font-semibold text-ink">本番の未ログイン状態では詳細が保護されます。ログインして項目一覧を確認してください。</p>
                ) : (
                  <>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {blockerSummary.map((summary) => {
                        const action = getLaunchSectionFixAction(summary.sectionId);
                        return (
                          <li key={summary.sectionId}>
                            {action ? (
                              <Link
                                href={action.href}
                                className="tap-target tap-feedback inline-flex items-center gap-1 rounded-full bg-paper px-3 py-1 text-xs font-semibold text-ink"
                              >
                                {summary.sectionLabel} {summary.count}件
                              </Link>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-paper px-3 py-1 text-xs font-semibold text-ink">
                                {summary.sectionLabel} {summary.count}件
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <ul className="mt-2 space-y-2">
                      {topBlockers.map((blocker) => {
                        const action = getLaunchSectionFixAction(blocker.sectionId);
                        return (
                          <li key={`${blocker.sectionId}:${blocker.itemId}`} className="rounded-lg bg-paper px-3 py-2">
                            <p className="text-sm font-semibold text-ink">
                              {blocker.sectionLabel}: {blocker.itemLabel}
                            </p>
                            <p className="mt-1 text-xs text-ink/70">{blocker.hint}</p>
                            {action ? (
                              <Link
                                href={action.href}
                                className="tap-target tap-feedback mt-2 inline-flex rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper"
                              >
                                {action.label}
                              </Link>
                            ) : (
                              <p className="mt-2 text-xs font-semibold text-ink/70">環境変数を設定して再読み込みしてください。</p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            ) : null}

            <div className="rounded-xl border border-ink/15 p-4">
              <div className="h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div className="h-full rounded-full bg-mint transition-all" style={{ width: `${progressPercent}%` }} />
              </div>
              <p className="mt-2 text-xs text-ink/70">
                {launch?.requiredRemaining === 0
                  ? "必須項目はすべて満たしています。"
                  : `必須項目が ${launch?.requiredRemaining ?? 0} 件残っています。`}
              </p>
            </div>

            <section className="space-y-3 rounded-xl border border-ink/15 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">公開前の棚卸し</p>
                  <p className="mt-1 text-xs text-ink/70">
                    自動チェックに加えて、人の目で見ておきたい項目です。全部で {manualChecklistTotal} 項目です。
                  </p>
                </div>
                <span className="rounded-full bg-paper px-3 py-1 text-xs font-semibold text-ink/70">
                  体調に合わせて「必須」から進めればOK
                </span>
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                {MANUAL_LAUNCH_CHECKLIST.map((section) => {
                  const toneClass =
                    section.tone === "required"
                      ? "border-coral/30 bg-coral/5"
                      : section.tone === "recommended"
                        ? "border-amber/30 bg-amber/10"
                        : "border-ink/15 bg-paper";

                  return (
                    <article key={section.id} className={`rounded-xl border p-4 ${toneClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-ink">{section.label}</h3>
                        <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-ink/70">
                          {section.items.length}項目
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-6 text-ink/70">{section.description}</p>
                      <ul className="mt-3 space-y-3">
                        {section.items.map((item) => (
                          <li key={item.label} className="rounded-lg bg-white/80 px-3 py-3">
                            <p className="text-sm font-semibold text-ink">{item.label}</p>
                            <p className="mt-1 text-xs leading-6 text-ink/70">{item.description}</p>
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            </section>

            <div className="space-y-3">
              {(launch?.sections ?? []).map((section) => (
                <section key={section.id} className="rounded-xl border border-ink/15 p-4">
                  <p className={`text-sm font-semibold ${section.ready ? "text-ink" : "text-coral"}`}>
                    {section.ready ? "OK" : "未達"}: {section.label}
                  </p>
                  {Array.isArray(section.items) && section.items.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {section.items.map((item) => (
                        <li key={item.id} className="rounded-lg bg-paper px-3 py-2">
                          <p className={`text-sm ${item.ready ? "text-ink" : "text-coral"} font-semibold`}>
                            {item.ready ? "OK" : "未達"}: {item.label}
                            {item.required === false ? " (任意)" : ""}
                          </p>
                          {item.hint ? <p className="mt-1 text-xs text-ink/70">{item.hint}</p> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Link href="/payments/setup" className="tap-target tap-feedback rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper">
                決済設定チェックへ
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
