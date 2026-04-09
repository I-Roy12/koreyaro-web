"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { commitmentLabel } from "@/components/commitment-gauge";
import { FeedbackToast, type FeedbackToastTone } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { useLoadGuard } from "@/lib/client/use-load-guard";
import { ADVICE_PUBLIC_ENABLED } from "@/lib/features/advice-public";
import { ProjectCardData } from "@/lib/types";

type ApiErrorPayload = {
  code?: string;
  message?: string;
};

type ProjectApiResponse = {
  project?: ProjectCardData;
  error?: ApiErrorPayload;
};

type ApplicationSubmitResponse = {
  warning?: string | null;
  error?: { code?: string; message?: string };
};

type ProjectDetailClientProps = {
  projectId: string;
  initialProject: ProjectCardData | null;
};

type ProjectLoadErrorKind = "not_found" | "forbidden" | "temporary" | "invalid_id";

function resolveProjectLoadError(status: number, error?: ApiErrorPayload): { kind: ProjectLoadErrorKind; message: string } {
  if (status === 404 || error?.code === "NOT_FOUND") {
    return {
      kind: "not_found",
      message: "投稿が存在しないか、すでに削除されています。"
    };
  }

  if (status === 401 || status === 403 || error?.code === "UNAUTHORIZED" || error?.code === "FORBIDDEN") {
    return {
      kind: "forbidden",
      message: "この投稿を表示する権限がありません。"
    };
  }

  return {
    kind: "temporary",
    message: error?.message ?? "一時的なエラーが発生しました。時間をおいて再試行してください。"
  };
}

export function ProjectDetailClient({ projectId, initialProject }: ProjectDetailClientProps) {
  const router = useRouter();
  const latestLoadRequestRef = useRef(0);

  const [project, setProject] = useState<ProjectCardData | null>(initialProject);
  const {
    loading,
    errorMessage,
    setLoading,
    setErrorMessage,
    clearErrorMessage,
    startTimeoutMonitor,
    clearTimeoutMonitor,
    resolveErrorMessage
  } = useLoadGuard({
    timeoutMs: 12_000,
    timeoutMessage: "投稿の読み込みに時間がかかっています。再読み込みしてください。",
    defaultErrorMessage: "一時的なエラーが発生しました。時間をおいて再試行してください。"
  });

  const [myLevel, setMyLevel] = useState(() => {
    if (!initialProject) return 5;
    return Math.max(1, Math.min(10, initialProject.requiredCommitmentLevel - 1));
  });
  const [message, setMessage] = useState("");
  const [availableDaysPerWeek, setAvailableDaysPerWeek] = useState(3);
  const [availableHoursPerDay, setAvailableHoursPerDay] = useState(2);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [projectLoadErrorKind, setProjectLoadErrorKind] = useState<ProjectLoadErrorKind | null>(
    initialProject ? null : "not_found"
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: FeedbackToastTone } | null>(null);

  useEffect(() => {
    setProject(initialProject);
    setLoading(false);
    setSuccessMessage(null);
    setWarningMessage(null);
    setProjectLoadErrorKind(initialProject ? null : "not_found");
    setErrorMessage(initialProject ? null : "投稿が存在しないか、すでに削除されています。");
    if (initialProject) {
      setMyLevel(Math.max(1, Math.min(10, initialProject.requiredCommitmentLevel - 1)));
    }
  }, [initialProject, projectId, setErrorMessage, setLoading]);

  const loadProject = useCallback(async () => {
    const requestId = latestLoadRequestRef.current + 1;
    latestLoadRequestRef.current = requestId;

    if (!projectId) {
      if (latestLoadRequestRef.current !== requestId) return;
      setProject(null);
      setProjectLoadErrorKind("invalid_id");
      setErrorMessage("投稿IDが不正です。ホームから開き直してください。");
      setLoading(false);
      return;
    }

    setLoading(true);
    setProjectLoadErrorKind(null);
    clearErrorMessage();
    startTimeoutMonitor();

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ProjectApiResponse>(`/api/projects/${projectId}`, {
        cache: "no-store",
        timeoutMs: 10_000
      });

      if (latestLoadRequestRef.current !== requestId) return;

      if (!response.ok || !json.project) {
        const loadError = resolveProjectLoadError(response.status, json.error);
        setProject(null);
        setProjectLoadErrorKind(loadError.kind);
        setErrorMessage(loadError.message);
        return;
      }

      setProject(json.project);
      setMyLevel(Math.max(1, Math.min(10, json.project.requiredCommitmentLevel - 1)));
      setProjectLoadErrorKind(null);
      clearErrorMessage();
    } catch (error) {
      if (latestLoadRequestRef.current !== requestId) return;
      setProject(null);
      setProjectLoadErrorKind("temporary");
      setErrorMessage(resolveErrorMessage(error));
    } finally {
      clearTimeoutMonitor();
      if (latestLoadRequestRef.current !== requestId) return;
      setLoading(false);
    }
  }, [clearErrorMessage, clearTimeoutMonitor, projectId, resolveErrorMessage, setErrorMessage, setLoading, startTimeoutMonitor]);

  useEffect(() => {
    if (initialProject) return;
    void loadProject();
  }, [initialProject, loadProject]);

  useEffect(() => {
    if (errorMessage) {
      setToast({ message: errorMessage, tone: "error" });
      return;
    }
    if (warningMessage) {
      setToast({ message: warningMessage, tone: "warning" });
      return;
    }
    if (successMessage) {
      setToast({ message: successMessage, tone: "success" });
    }
  }, [errorMessage, successMessage, warningMessage]);

  const requiredLevel = project?.requiredCommitmentLevel ?? 5;
  const mismatch = useMemo(() => myLevel < requiredLevel, [myLevel, requiredLevel]);
  const loadErrorTitle = useMemo(() => {
    if (projectLoadErrorKind === "not_found") return "投稿が存在しません";
    if (projectLoadErrorKind === "forbidden") return "閲覧権限がありません";
    if (projectLoadErrorKind === "invalid_id") return "投稿IDが不正です";
    return "読み込みに失敗しました";
  }, [projectLoadErrorKind]);

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !projectId) return;

    const trimmedMessage = message.trim();
    if (!trimmedMessage) {
      setErrorMessage("参加メッセージを入力してください");
      return;
    }

    if (!Number.isFinite(availableDaysPerWeek) || availableDaysPerWeek < 1 || availableDaysPerWeek > 7) {
      setErrorMessage("週に稼働できる日数を1〜7日で入力してください");
      return;
    }

    if (!Number.isFinite(availableHoursPerDay) || availableHoursPerDay < 1 || availableHoursPerDay > 24) {
      setErrorMessage("1日あたりの稼働時間を1〜24時間で入力してください");
      return;
    }

    const availableHoursPerWeek = availableDaysPerWeek * availableHoursPerDay;

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    setWarningMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ApplicationSubmitResponse>(`/api/projects/${projectId}/applications`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: trimmedMessage,
          commitmentLevel: myLevel,
          availableDaysPerWeek,
          availableHoursPerDay,
          availableHoursPerWeek
        }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=/projects/${projectId}`);
          return;
        }
        throw new Error(json.error?.message ?? "参加申込みの送信に失敗しました");
      }

      setSuccessMessage("参加申込みを送信しました。返答をお待ちください。");
      setWarningMessage(json.warning ?? null);
      setMessage("");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (loading) {
    return <main className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-card sm:p-6">読み込み中...</main>;
  }

  if (!project) {
    return (
      <main className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <p className="text-sm font-semibold text-ink">{loadErrorTitle}</p>
        <p className="mt-1 text-sm font-medium text-coral">
          {errorMessage ?? "一時的なエラーが発生しました。時間をおいて再試行してください。"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadProject()}
            className="tap-target tap-feedback rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink"
          >
            再試行
          </button>
          <Link
            href="/projects"
            className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
          >
            一覧へ戻る
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-4 sm:gap-6 lg:grid-cols-[1.4fr_1fr]">
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-card sm:space-y-4 sm:p-6">
        <MobileBackButton fallbackHref="/projects" />
        <p className="inline-flex rounded-full bg-ink px-3 py-1 text-xs font-medium text-paper">募集中</p>
        <h2 className="font-[var(--font-heading)] text-xl font-semibold sm:text-2xl">{project.title}</h2>
        <p className="text-[13px] text-ink/75 sm:text-sm">{project.summary}</p>

        <div className="grid gap-2.5 rounded-xl bg-paper p-3 text-[13px] sm:grid-cols-3 sm:gap-3 sm:p-4 sm:text-sm">
          <p>予算: ¥{project.budgetYen.toLocaleString("ja-JP")}</p>
          <p>締切: {project.deadline}</p>
          <p>
            必要責任: {requiredLevel}/10 ({commitmentLabel(requiredLevel)})
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px] sm:gap-2 sm:text-xs">
          {ADVICE_PUBLIC_ENABLED ? (
            <>
              <Link
                href={`/advice/new?type=ai&projectId=${projectId}`}
                className="tap-target tap-feedback inline-flex items-center rounded-full bg-mint px-3 py-1 font-medium text-paper"
              >
                AIに相談
              </Link>
              <Link
                href={`/advice/new?type=human&projectId=${projectId}`}
                className="tap-target tap-feedback inline-flex items-center rounded-full bg-coral px-3 py-1 font-medium text-paper"
              >
                アドバイザーに相談
              </Link>
            </>
          ) : null}
          <Link
            href={`/projects/${projectId}/room`}
            className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink px-3 py-1 font-medium text-paper"
          >
            実行ルームを開く
          </Link>
          <Link
            href={`/projects/${projectId}/applications`}
            className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-3 py-1 font-medium text-ink"
          >
            参加申込みを見る
          </Link>
        </div>
      </section>

      <aside className="space-y-3 rounded-2xl bg-white p-5 shadow-card sm:space-y-4 sm:p-6">
        <h3 className="font-[var(--font-heading)] text-lg font-semibold sm:text-xl">参加を申し込む</h3>

        <form className="space-y-3 sm:space-y-4" onSubmit={submitApplication}>
          <label className="block space-y-1.5 sm:space-y-2">
            <span className="text-[13px] font-medium sm:text-sm">参加メッセージ</span>
            <textarea
              className="h-24 w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              placeholder="自分が貢献できる内容を記載"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>

          <label className="block space-y-1.5 sm:space-y-2">
            <span className="text-[13px] font-medium sm:text-sm">週に稼働できる日数</span>
            <input
              type="number"
              min={1}
              max={7}
              value={availableDaysPerWeek}
              onChange={(event) => setAvailableDaysPerWeek(Number(event.target.value))}
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
            />
          </label>

          <label className="block space-y-1.5 sm:space-y-2">
            <span className="text-[13px] font-medium sm:text-sm">1日あたりの稼働時間の目安</span>
            <input
              type="number"
              min={1}
              max={24}
              value={availableHoursPerDay}
              onChange={(event) => setAvailableHoursPerDay(Number(event.target.value))}
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
            />
            <p className="text-xs text-ink/60">
              合計の目安: 週{availableDaysPerWeek}日 x 1日{availableHoursPerDay}時間 = 週
              {availableDaysPerWeek * availableHoursPerDay}時間
            </p>
          </label>

          <div className="space-y-1.5 sm:space-y-2">
            <p className="text-[13px] font-medium sm:text-sm">
              引き受ける責任レベル: {myLevel}/10 ({commitmentLabel(myLevel)})
            </p>
            <input
              type="range"
              min={1}
              max={10}
              value={myLevel}
              onChange={(event) => setMyLevel(Number(event.target.value))}
              className="w-full accent-coral"
            />
            {mismatch ? (
              <p className="rounded-xl bg-coral/10 p-2 text-xs font-medium text-coral">
                この募集は責任レベル{requiredLevel}です。あなたの設定は{myLevel}のため、承認時に確認が必要です。
              </p>
            ) : (
              <p className="rounded-xl bg-mint/15 p-2 text-xs font-medium text-mint">募集条件と責任レベルが整合しています。</p>
            )}
          </div>

          {errorMessage ? <p className="hidden rounded-xl bg-coral/10 p-2 text-xs font-medium text-coral sm:block">{errorMessage}</p> : null}
          {successMessage ? <p className="hidden rounded-xl bg-mint/20 p-2 text-xs font-medium text-ink sm:block">{successMessage}</p> : null}
          {warningMessage ? <p className="hidden rounded-xl bg-amber/30 p-2 text-xs font-medium text-ink sm:block">{warningMessage}</p> : null}

          <div className="mobile-submit-dock">
            <button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="tap-target tap-feedback w-full rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "送信中..." : "参加申込みを送信"}
            </button>
          </div>
        </form>
      </aside>
      <FeedbackToast
        message={toast?.message ?? null}
        tone={toast?.tone ?? "error"}
        onClose={() => setToast(null)}
      />
    </main>
  );
}
