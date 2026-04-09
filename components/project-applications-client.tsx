"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FeedbackToast, type FeedbackToastTone } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";

type ApplicationStatus = "pending" | "accepted" | "rejected";

type ApplicationItem = {
  id: string;
  applicantName: string;
  message: string;
  commitmentLevel: number;
  availableDaysPerWeek?: number;
  availableHoursPerDay?: number;
  availableHoursPerWeek?: number;
  status: ApplicationStatus;
  createdAt: string;
};

type ResponseShape = {
  requiredCommitmentLevel: number;
  items: ApplicationItem[];
};

type ApiErrorResponse = {
  error?: { code?: string; message?: string };
};

type ProjectApplicationsClientProps = {
  projectId: string;
  initialData: ResponseShape | null;
};

const statusLabels: Record<ApplicationStatus, string> = {
  pending: "確認中",
  accepted: "承認済み",
  rejected: "見送り"
};

const statusClass: Record<ApplicationStatus, string> = {
  pending: "bg-amber text-ink",
  accepted: "bg-mint text-paper",
  rejected: "bg-ink/20 text-ink"
};

export function ProjectApplicationsClient({ projectId, initialData }: ProjectApplicationsClientProps) {
  const router = useRouter();
  const [data, setData] = useState<ResponseShape | null>(initialData);
  const [loading, setLoading] = useState(initialData === null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: FeedbackToastTone } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ResponseShape | { error?: { message?: string } }>(
        `/api/projects/${projectId}/applications`,
        { cache: "no-store", timeoutMs: 10_000 }
      );

      if (!response.ok) {
        throw new Error((json as { error?: { message?: string } }).error?.message ?? "参加申込み一覧の取得に失敗しました");
      }

      setData(json as ResponseShape);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setData(initialData);
    if (initialData) {
      setLoading(false);
      return;
    }
    void load();
  }, [initialData, load]);

  useEffect(() => {
    if (errorMessage) {
      setToast({ message: errorMessage, tone: "error" });
      return;
    }
    if (successMessage) {
      setToast({ message: successMessage, tone: "success" });
    }
  }, [errorMessage, successMessage]);

  const sortedItems = useMemo(() => {
    return [...(data?.items ?? [])].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [data?.items]);

  async function updateStatus(id: string, mode: "accept" | "reject") {
    setUpdatingId(id);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/applications/${id}/${mode}`, {
        method: "POST",
        timeoutMs: 15_000
      });
      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/applications`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "更新に失敗しました");
      }
      setSuccessMessage(mode === "accept" ? "参加申込みを承認しました。" : "参加申込みを見送りにしました。");
      await load();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) {
    return <main className="mx-auto max-w-5xl rounded-2xl bg-white p-6 shadow-card">参加申込み一覧を読み込み中...</main>;
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-5xl rounded-2xl bg-white p-6 shadow-card">
        <p className="text-sm font-medium text-coral">{errorMessage ?? "参加申込み一覧を取得できませんでした"}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="tap-target tap-feedback mt-3 rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink"
        >
          再試行
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-4">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-heading)] text-2xl font-semibold">参加申込み管理</h2>
            <p className="text-sm text-ink/70">
              要求責任レベル: {data.requiredCommitmentLevel}/10
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MobileBackButton fallbackHref={`/projects/${projectId}`} />
            <Link
              href={`/projects/${projectId}`}
              className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
            >
              募集詳細へ戻る
            </Link>
          </div>
        </div>
      </section>

      {errorMessage ? <p className="hidden rounded-xl bg-coral/10 px-3 py-2 text-sm font-medium text-coral sm:block">{errorMessage}</p> : null}
      {successMessage ? <p className="hidden rounded-xl bg-mint/20 px-3 py-2 text-sm font-medium text-ink sm:block">{successMessage}</p> : null}
      <div className="sm:hidden">
        <FeedbackToast
          message={toast?.message ?? null}
          tone={toast?.tone ?? "error"}
          onClose={() => setToast(null)}
        />
      </div>

      <section className="space-y-3">
        {sortedItems.length === 0 ? (
          <article className="rounded-2xl bg-white p-5 shadow-card">
            <p className="text-sm text-ink/70">まだ参加申込みはありません。</p>
          </article>
        ) : null}

        {sortedItems.map((application) => {
          const diff = application.commitmentLevel - data.requiredCommitmentLevel;
          const diffLabel = diff >= 0 ? `+${diff}` : `${diff}`;

          return (
            <article key={application.id} className="rounded-2xl bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{application.applicantName}</p>
                  <p className="text-xs text-ink/60">申込み日時: {new Date(application.createdAt).toLocaleString("ja-JP")}</p>
                </div>
                <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusClass[application.status]}`}>
                  {statusLabels[application.status]}
                </span>
              </div>

              <p className="mt-3 text-sm text-ink/80">{application.message}</p>

              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-ink/10 px-2 py-1">責任レベル: {application.commitmentLevel}/10</span>
                <span className={`rounded-full px-2 py-1 ${diff >= 0 ? "bg-mint/20 text-ink" : "bg-coral/20 text-coral"}`}>
                  差分: {diffLabel}
                </span>
                {application.availableDaysPerWeek && application.availableHoursPerDay ? (
                  <span className="rounded-full bg-ink/10 px-2 py-1">
                    稼働目安: 週{application.availableDaysPerWeek}日 / 1日{application.availableHoursPerDay}h
                  </span>
                ) : application.availableHoursPerWeek ? (
                  <span className="rounded-full bg-ink/10 px-2 py-1">稼働目安: 週{application.availableHoursPerWeek}h</span>
                ) : null}
              </div>

              {application.status === "pending" ? (
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    disabled={updatingId === application.id}
                    onClick={() => updateStatus(application.id, "accept")}
                    aria-busy={updatingId === application.id}
                    className="tap-target tap-feedback rounded-full bg-mint px-4 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {updatingId === application.id ? "処理中..." : "承認"}
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === application.id}
                    onClick={() => updateStatus(application.id, "reject")}
                    aria-busy={updatingId === application.id}
                    className="tap-target tap-feedback rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {updatingId === application.id ? "処理中..." : "見送り"}
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>
    </main>
  );
}
