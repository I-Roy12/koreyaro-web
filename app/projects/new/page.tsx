"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { commitmentLabel } from "@/components/commitment-gauge";
import { FeedbackToast, type FeedbackToastTone } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { PREFECTURES } from "@/lib/projects/regions";

type FormState = {
  title: string;
  summary: string;
  category: string;
  region: string;
  budgetYen: number;
  deadline: string;
  requiredCommitmentLevel: number;
};

const initialForm: FormState = {
  title: "",
  summary: "",
  category: "",
  region: "",
  budgetYen: 120000,
  deadline: "",
  requiredCommitmentLevel: 6
};

export default function NewProjectPage() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(initialForm);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successProjectId, setSuccessProjectId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: FeedbackToastTone } | null>(null);

  const expectation = useMemo(() => {
    if (form.requiredCommitmentLevel <= 3) return "軽め: 返信は緩やか、短時間参加OK";
    if (form.requiredCommitmentLevel <= 7) return "中ぐらい: 週次進捗共有、期限を守る前提";
    return "重め: 即応・期限厳守・途中離脱は原則不可";
  }, [form.requiredCommitmentLevel]);

  const currentStep = successProjectId ? 3 : isPreviewOpen ? 2 : 1;

  useEffect(() => {
    if (errorMessage) {
      setToast({ message: errorMessage, tone: "error" });
      return;
    }
    if (successProjectId) {
      setToast({ message: "投稿が完了しました。", tone: "success" });
    }
  }, [errorMessage, successProjectId]);

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errorMessage) {
      setErrorMessage(null);
    }
  }

  function validateForm(): string | null {
    if (!form.title.trim()) return "タイトルを入力してください。";
    if (!form.summary.trim()) return "概要を入力してください。";
    if (!Number.isFinite(form.budgetYen) || form.budgetYen < 0) {
      return "予算は0円以上で入力してください。";
    }
    if (form.requiredCommitmentLevel < 1 || form.requiredCommitmentLevel > 10) {
      return "責任レベルは1〜10で設定してください。";
    }
    return null;
  }

  function validationMessage(detail: string): string {
    return `入力内容を確認してください。${detail}`;
  }

  function openPreview() {
    if (isSubmitting) return;
    const error = validateForm();
    if (error) {
      setErrorMessage(validationMessage(error));
      return;
    }

    setErrorMessage(null);
    setIsPreviewOpen(true);
  }

  async function submitProject() {
    if (isSubmitting) return;
    const error = validateForm();
    if (error) {
      setErrorMessage(validationMessage(error));
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<{
        project?: { id: string };
        error?: { code?: string; message?: string };
      }>("/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          summary: form.summary.trim(),
          category: form.category.trim() || undefined,
          region: form.region || undefined,
          budgetYen: form.budgetYen,
          deadline: form.deadline || undefined,
          requiredCommitmentLevel: form.requiredCommitmentLevel
        }),
        timeoutMs: 15_000
      });

      if (!response.ok || !json.project) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push("/login?next=/projects/new");
          return;
        }
        throw new Error(json.error?.message ?? "投稿に失敗しました");
      }

      setSuccessProjectId(json.project.id);
      setIsPreviewOpen(false);
      setErrorMessage(null);
      setForm(initialForm);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setIsSubmitting(false);
    }
  }

  function startNextPost() {
    setSuccessProjectId(null);
    setIsPreviewOpen(false);
    setErrorMessage(null);
    setToast(null);
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 sm:space-y-6">
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <MobileBackButton fallbackHref="/projects" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">募集作成</h2>
        <p className="mt-2 text-sm text-ink/70">責任レベルを先に明示して、参加申込み時の期待値ズレを減らします。</p>

        <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
          <p className={`rounded-full px-3 py-2 text-center font-semibold ${currentStep >= 1 ? "bg-ink text-paper" : "bg-ink/10 text-ink/60"}`}>
            1. 入力
          </p>
          <p className={`rounded-full px-3 py-2 text-center font-semibold ${currentStep >= 2 ? "bg-ink text-paper" : "bg-ink/10 text-ink/60"}`}>
            2. 確認
          </p>
          <p className={`rounded-full px-3 py-2 text-center font-semibold ${currentStep >= 3 ? "bg-mint text-paper" : "bg-ink/10 text-ink/60"}`}>
            3. 完了
          </p>
        </div>

        {successProjectId ? (
          <div className="mt-6 rounded-2xl border border-mint/40 bg-mint/15 p-4">
            <p className="text-sm font-semibold text-ink">投稿が完了しました。</p>
            <p className="mt-1 text-xs text-ink/70">投稿ID: {successProjectId}</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Link
                href={`/projects/${successProjectId}`}
                className="tap-target tap-feedback inline-flex w-full items-center justify-center rounded-full bg-mint px-4 py-3 text-sm font-semibold text-paper sm:w-auto"
              >
                投稿詳細を見る
              </Link>
              <Link
                href="/projects"
                className="tap-target tap-feedback inline-flex w-full items-center justify-center rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper sm:w-auto"
              >
                一覧を見る
              </Link>
              <button
                type="button"
                onClick={startNextPost}
                className="tap-target tap-feedback w-full rounded-full bg-ink/10 px-4 py-3 text-sm font-semibold text-ink sm:w-auto"
              >
                続けて投稿する
              </button>
            </div>
          </div>
        ) : null}

        {errorMessage ? (
          <p aria-live="polite" className="mt-4 rounded-xl bg-coral/10 p-3 text-sm font-medium text-coral">
            {errorMessage}
          </p>
        ) : null}
      </section>

      {!successProjectId && !isPreviewOpen ? (
        <section className="rounded-2xl border border-ink/15 bg-white p-5 shadow-card sm:p-6">
          <form className="space-y-5" onSubmit={(event) => event.preventDefault()}>
            <label className="block space-y-2">
              <span className="text-sm font-medium">タイトル</span>
              <input
                className="w-full rounded-xl border border-ink/20 px-3 py-2.5 text-base sm:text-sm"
                placeholder="例: 地域マルシェを立ち上げる"
                value={form.title}
                onChange={(event) => updateForm("title", event.target.value)}
              />
            </label>

            <label className="block space-y-2">
              <span className="text-sm font-medium">概要</span>
              <textarea
                className="h-28 w-full rounded-xl border border-ink/20 px-3 py-2.5 text-base sm:text-sm"
                placeholder="目的、現状、必要な協力を記載"
                value={form.summary}
                onChange={(event) => updateForm("summary", event.target.value)}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="text-sm font-medium">カテゴリ</span>
                <input
                  className="w-full rounded-xl border border-ink/20 px-3 py-2.5 text-base sm:text-sm"
                  placeholder="例: イベント"
                  value={form.category}
                  onChange={(event) => updateForm("category", event.target.value)}
                />
              </label>
              <label className="block space-y-2">
                <span className="text-sm font-medium">地域（都道府県・任意）</span>
                <select
                  className="tap-target w-full rounded-xl border border-ink/20 bg-white px-3 py-3 text-base"
                  value={form.region}
                  onChange={(event) => updateForm("region", event.target.value)}
                >
                  <option value="">未設定</option>
                  {PREFECTURES.map((prefecture) => (
                    <option key={prefecture} value={prefecture}>
                      {prefecture}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-2">
                <span className="text-sm font-medium">予算(円)</span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-ink/20 px-3 py-2.5 text-base sm:text-sm"
                  placeholder="120000"
                  value={form.budgetYen}
                  onChange={(event) => updateForm("budgetYen", Number(event.target.value) || 0)}
                />
              </label>
            </div>

            <label className="block space-y-2">
              <span className="text-sm font-medium">締切</span>
              <input
                type="date"
                className="w-full rounded-xl border border-ink/20 px-3 py-2.5 text-base sm:text-sm"
                value={form.deadline}
                onChange={(event) => updateForm("deadline", event.target.value)}
              />
            </label>

            <div className="space-y-3 rounded-xl border border-ink/15 bg-paper p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">求める責任レベル</p>
                <p className="text-sm font-medium text-coral">
                  {form.requiredCommitmentLevel}/10 ({commitmentLabel(form.requiredCommitmentLevel)})
                </p>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={form.requiredCommitmentLevel}
                onChange={(event) => updateForm("requiredCommitmentLevel", Number(event.target.value))}
                className="w-full accent-coral"
              />
              <p className="text-xs text-ink/70">{expectation}</p>
            </div>

            <div className="mobile-submit-dock">
              <button
                type="button"
                onClick={openPreview}
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="tap-target tap-feedback w-full rounded-full bg-ink px-5 py-3.5 text-sm font-semibold text-paper"
              >
                投稿内容を確認する
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {!successProjectId && isPreviewOpen ? (
        <section className="rounded-2xl border border-ink/15 bg-white p-5 shadow-card sm:p-6">
          <h3 className="font-[var(--font-heading)] text-xl font-semibold">投稿内容の確認</h3>
          <p className="mt-1 text-sm text-ink/70">内容に問題なければ投稿してください。修正する場合は「戻って修正」を押します。</p>

          <div className="mt-4 space-y-3 rounded-xl bg-paper p-4 text-sm">
            <p>
              <span className="font-semibold">タイトル:</span> {form.title}
            </p>
            <p>
              <span className="font-semibold">概要:</span> {form.summary}
            </p>
            <p>
              <span className="font-semibold">カテゴリ:</span> {form.category || "未設定"}
            </p>
            <p>
              <span className="font-semibold">地域:</span> {form.region || "未設定"}
            </p>
            <p>
              <span className="font-semibold">予算:</span> ¥{form.budgetYen.toLocaleString("ja-JP")}
            </p>
            <p>
              <span className="font-semibold">締切:</span> {form.deadline || "未設定"}
            </p>
            <p>
              <span className="font-semibold">責任レベル:</span> {form.requiredCommitmentLevel}/10 ({commitmentLabel(form.requiredCommitmentLevel)})
            </p>
          </div>

          <div className="mobile-submit-dock mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              onClick={submitProject}
              className="tap-target tap-feedback w-full rounded-full bg-ink px-5 py-3.5 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "投稿を確定中..." : "この内容で投稿する"}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsPreviewOpen(false)}
              className="tap-target tap-feedback w-full rounded-full bg-ink/10 px-5 py-3.5 text-sm font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              戻って修正
            </button>
          </div>
        </section>
      ) : null}
      <FeedbackToast
        message={toast?.message ?? null}
        tone={toast?.tone ?? "error"}
        onClose={() => setToast(null)}
      />
    </main>
  );
}
