"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { useLoadGuard } from "@/lib/client/use-load-guard";

type UserBlock = {
  blockerUserId: string;
  blockedUserId: string;
  createdAt: string;
};

type ReportItem = {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: "open" | "reviewing" | "resolved";
  createdAt: string;
};

type BlocksResponse = {
  items?: UserBlock[];
  error?: { message?: string };
};

type QueueResponse = {
  items?: ReportItem[];
  error?: { message?: string };
};

const REPORT_TARGET_TYPES = [
  { value: "user", label: "ユーザー" },
  { value: "project", label: "募集" },
  { value: "message", label: "メッセージ" },
  { value: "advice_session", label: "相談セッション" }
] as const;

const REPORT_STATUSES: Array<{ value: ReportItem["status"]; label: string }> = [
  { value: "open", label: "Open" },
  { value: "reviewing", label: "Reviewing" },
  { value: "resolved", label: "Resolved" }
];

export function SafetyCenterClient() {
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
    initialLoading: true,
    timeoutMessage: "セーフティ設定の読み込みに時間がかかっています。再読み込みしてください。"
  });

  const [blockedUsers, setBlockedUsers] = useState<UserBlock[]>([]);
  const [adminReports, setAdminReports] = useState<ReportItem[] | null>(null);
  const [reportTargetType, setReportTargetType] = useState("user");
  const [reportTargetId, setReportTargetId] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [blockUserId, setBlockUserId] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [isSubmittingBlock, setIsSubmittingBlock] = useState(false);
  const [updatingReportId, setUpdatingReportId] = useState<string | null>(null);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    clearErrorMessage();
    startTimeoutMonitor();

    try {
      const blocksPromise = fetchJsonWithTimeout<BlocksResponse>("/api/moderation/blocks", { cache: "no-store" });
      const queuePromise = fetchJsonWithTimeout<QueueResponse>("/api/moderation/queue?limit=10", { cache: "no-store" });
      const [blocksResult, queueResult] = await Promise.allSettled([blocksPromise, queuePromise]);

      if (blocksResult.status === "rejected") {
        throw blocksResult.reason;
      }
      const { response: blocksResponse, data: blocksJson } = blocksResult.value;
      if (!blocksResponse.ok || !Array.isArray(blocksJson.items)) {
        throw new Error(blocksJson.error?.message ?? "ブロック一覧の取得に失敗しました");
      }
      setBlockedUsers(blocksJson.items);

      if (queueResult.status === "fulfilled") {
        const { response: queueResponse, data: queueJson } = queueResult.value;
        if (queueResponse.ok && Array.isArray(queueJson.items)) {
          setAdminReports(queueJson.items);
        } else if (queueResponse.status === 403) {
          setAdminReports(null);
        }
      }
    } catch (error) {
      setErrorMessage(resolveErrorMessage(error));
    } finally {
      clearTimeoutMonitor();
      setLoading(false);
    }
  }, [clearErrorMessage, clearTimeoutMonitor, resolveErrorMessage, setErrorMessage, setLoading, startTimeoutMonitor]);

  useEffect(() => {
    void loadInitialData();
    return () => clearTimeoutMonitor();
  }, [clearTimeoutMonitor, loadInitialData]);

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmittingReport) return;

    setIsSubmittingReport(true);
    setFeedbackMessage(null);
    clearErrorMessage();

    try {
      const { response, data } = await fetchJsonWithTimeout<{ error?: { message?: string } }>("/api/moderation/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetType: reportTargetType,
          targetId: reportTargetId,
          reason: reportReason,
          details: reportDetails
        })
      });

      if (!response.ok) {
        throw new Error(data.error?.message ?? "通報の送信に失敗しました");
      }

      setReportTargetId("");
      setReportReason("");
      setReportDetails("");
      setFeedbackMessage("通報を受け付けました。確認後に対応します。");
      await loadInitialData();
    } catch (error) {
      setErrorMessage(resolveErrorMessage(error));
    } finally {
      setIsSubmittingReport(false);
    }
  }

  async function submitBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmittingBlock) return;

    setIsSubmittingBlock(true);
    setFeedbackMessage(null);
    clearErrorMessage();

    try {
      const { response, data } = await fetchJsonWithTimeout<{ error?: { message?: string } }>("/api/moderation/blocks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: blockUserId })
      });

      if (!response.ok) {
        throw new Error(data.error?.message ?? "ブロックに失敗しました");
      }

      setBlockUserId("");
      setFeedbackMessage("ブロック設定を保存しました。");
      await loadInitialData();
    } catch (error) {
      setErrorMessage(resolveErrorMessage(error));
    } finally {
      setIsSubmittingBlock(false);
    }
  }

  async function unblockUser(userId: string) {
    setFeedbackMessage(null);
    clearErrorMessage();
    try {
      const { response, data } = await fetchJsonWithTimeout<{ error?: { message?: string } }>(`/api/moderation/blocks/${userId}`, {
        method: "DELETE"
      });
      if (!response.ok) {
        throw new Error(data.error?.message ?? "ブロック解除に失敗しました");
      }
      setFeedbackMessage("ブロックを解除しました。");
      await loadInitialData();
    } catch (error) {
      setErrorMessage(resolveErrorMessage(error));
    }
  }

  async function updateReportStatus(reportId: string, status: ReportItem["status"]) {
    if (updatingReportId) return;

    setUpdatingReportId(reportId);
    setFeedbackMessage(null);
    clearErrorMessage();

    try {
      const { response, data } = await fetchJsonWithTimeout<{ error?: { message?: string } }>(`/api/moderation/reports/${reportId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status })
      });
      if (!response.ok) {
        throw new Error(data.error?.message ?? "通報ステータスの更新に失敗しました");
      }
      setFeedbackMessage("通報ステータスを更新しました。");
      await loadInitialData();
    } catch (error) {
      setErrorMessage(resolveErrorMessage(error));
    } finally {
      setUpdatingReportId(null);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">セーフティセンター</h2>
        <p className="mt-2 text-sm text-ink/75">
          不適切な投稿の通報と、特定ユーザーのブロックを管理できます。
        </p>
        {loading ? <p className="mt-3 text-sm text-ink/70">読み込み中...</p> : null}
        {errorMessage ? <p className="mt-3 text-sm font-medium text-coral">{errorMessage}</p> : null}
        {feedbackMessage ? <p className="mt-3 text-sm font-medium text-mint">{feedbackMessage}</p> : null}
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <h3 className="font-[var(--font-heading)] text-xl font-semibold">通報する</h3>
        <form className="mt-4 space-y-3" onSubmit={submitReport}>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">対象種別</span>
            <select
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={reportTargetType}
              onChange={(event) => setReportTargetType(event.target.value)}
            >
              {REPORT_TARGET_TYPES.map((target) => (
                <option key={target.value} value={target.value}>
                  {target.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">対象ID</span>
            <input
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={reportTargetId}
              onChange={(event) => setReportTargetId(event.target.value)}
              placeholder="例: project-123 / user-id"
              required
              maxLength={128}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">理由</span>
            <input
              className="w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
              placeholder="例: スパム投稿"
              required
              maxLength={120}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">詳細（任意）</span>
            <textarea
              className="h-24 w-full rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value)}
              maxLength={2000}
            />
          </label>
          <div className="mobile-submit-dock">
            <button
              type="submit"
              className="tap-target tap-feedback inline-flex w-full items-center justify-center rounded-full bg-coral px-4 py-2 text-sm font-semibold text-paper disabled:opacity-60 sm:w-auto"
              disabled={isSubmittingReport}
            >
              {isSubmittingReport ? "送信中..." : "通報を送信"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <h3 className="font-[var(--font-heading)] text-xl font-semibold">ブロック管理</h3>
        <form className="mt-4 grid gap-2 sm:flex sm:flex-wrap sm:items-center" onSubmit={submitBlock}>
          <input
            className="min-w-56 flex-1 rounded-xl border border-ink/20 px-3 py-2 text-base sm:text-sm"
            value={blockUserId}
            onChange={(event) => setBlockUserId(event.target.value)}
            placeholder="ブロックするユーザーID"
            required
            maxLength={128}
          />
          <div className="mobile-submit-dock sm:w-auto">
            <button
              type="submit"
              className="tap-target tap-feedback inline-flex w-full items-center justify-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-60 sm:w-auto"
              disabled={isSubmittingBlock}
            >
              {isSubmittingBlock ? "保存中..." : "ブロック追加"}
            </button>
          </div>
        </form>

        <ul className="mt-4 space-y-2">
          {blockedUsers.length === 0 ? (
            <li className="text-sm text-ink/65">現在ブロック中のユーザーはいません。</li>
          ) : (
            blockedUsers.map((item) => (
              <li key={item.blockedUserId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2">
                <div className="text-sm">
                  <p className="font-medium text-ink">ユーザーID: {item.blockedUserId}</p>
                  <p className="text-xs text-ink/65">追加日時: {new Date(item.createdAt).toLocaleString("ja-JP")}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void unblockUser(item.blockedUserId)}
                  className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-3 py-1.5 text-xs font-semibold text-ink"
                >
                  解除
                </button>
              </li>
            ))
          )}
        </ul>
      </section>

      {adminReports ? (
        <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
          <h3 className="font-[var(--font-heading)] text-xl font-semibold">管理キュー（管理者）</h3>
          <ul className="mt-4 space-y-2">
            {adminReports.length === 0 ? (
              <li className="text-sm text-ink/65">オープン中の通報はありません。</li>
            ) : (
              adminReports.map((report) => (
                <li key={report.id} className="rounded-xl bg-paper px-3 py-2 text-sm">
                  <p className="font-medium text-ink">
                    {report.targetType} / {report.targetId}
                  </p>
                  <p className="text-ink/75">{report.reason}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-ink/60">{new Date(report.createdAt).toLocaleString("ja-JP")}</p>
                    <div className="flex flex-wrap gap-1">
                      {REPORT_STATUSES.map((status) => (
                        <button
                          key={`${report.id}-${status.value}`}
                          type="button"
                          onClick={() => void updateReportStatus(report.id, status.value)}
                          disabled={updatingReportId !== null}
                          className={`tap-target tap-feedback rounded-full px-2.5 py-1 text-xs font-semibold ${
                            report.status === status.value
                              ? "bg-ink text-paper"
                              : "bg-ink/10 text-ink"
                          } disabled:opacity-60`}
                        >
                          {updatingReportId === report.id && report.status !== status.value ? "更新中..." : status.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
