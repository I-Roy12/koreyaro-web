"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DetailedProjectFilters,
  formatDetailedProjectFilterSummary,
  hasDetailedProjectFilters
} from "@/lib/projects/detail-filters";

type DetailedProjectFiltersProps = {
  filters: DetailedProjectFilters;
  resultCount: number;
  onApply: (filters: DetailedProjectFilters) => void;
  onClear: () => void;
  tone?: "dark" | "light";
};

type FormState = {
  commitmentMin: string;
  commitmentMax: string;
  budgetMin: string;
  budgetMax: string;
  deadlineUntil: string;
};

const commitmentOptions = Array.from({ length: 10 }, (_, index) => String(index + 1));

function toFormState(filters: DetailedProjectFilters): FormState {
  return {
    commitmentMin: filters.commitmentMin?.toString() ?? "",
    commitmentMax: filters.commitmentMax?.toString() ?? "",
    budgetMin: filters.budgetMin?.toString() ?? "",
    budgetMax: filters.budgetMax?.toString() ?? "",
    deadlineUntil: filters.deadlineUntil ?? ""
  };
}

function toPositiveInteger(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function toCommitmentLevel(value: string): number | null {
  const parsed = toPositiveInteger(value);
  if (parsed === null || parsed < 1 || parsed > 10) return null;
  return parsed;
}

function normalizeFormState(form: FormState): DetailedProjectFilters {
  const commitmentMin = toCommitmentLevel(form.commitmentMin);
  const commitmentMax = toCommitmentLevel(form.commitmentMax);
  const budgetMin = toPositiveInteger(form.budgetMin);
  const budgetMax = toPositiveInteger(form.budgetMax);

  return {
    commitmentMin:
      commitmentMin !== null && commitmentMax !== null ? Math.min(commitmentMin, commitmentMax) : commitmentMin,
    commitmentMax:
      commitmentMin !== null && commitmentMax !== null ? Math.max(commitmentMin, commitmentMax) : commitmentMax,
    budgetMin: budgetMin !== null && budgetMax !== null ? Math.min(budgetMin, budgetMax) : budgetMin,
    budgetMax: budgetMin !== null && budgetMax !== null ? Math.max(budgetMin, budgetMax) : budgetMax,
    deadlineUntil: form.deadlineUntil || null
  };
}

export function DetailedProjectFiltersPanel({
  filters,
  resultCount,
  onApply,
  onClear,
  tone = "light"
}: DetailedProjectFiltersProps) {
  const [form, setForm] = useState<FormState>(() => toFormState(filters));
  const normalizedDraft = useMemo(() => normalizeFormState(form), [form]);
  const summaries = useMemo(() => formatDetailedProjectFilterSummary(filters), [filters]);
  const hasFilters = hasDetailedProjectFilters(filters);
  const isDark = tone === "dark";

  useEffect(() => {
    setForm(toFormState(filters));
  }, [filters]);

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(normalizedDraft);
  }

  const inputClass = isDark
    ? "rounded-2xl border border-paper/15 bg-paper px-3 py-2 text-sm text-ink outline-none transition focus:border-coral"
    : "rounded-2xl border border-ink/15 bg-paper px-3 py-2 text-sm text-ink outline-none transition focus:border-coral";
  const panelClass = isDark
    ? "rounded-2xl border border-paper/10 bg-paper/8 p-4 sm:p-5"
    : "rounded-2xl border border-ink/10 bg-ink/[0.03] p-4 sm:p-5";
  const labelClass = isDark ? "text-xs font-semibold text-paper/80" : "text-xs font-semibold text-ink/70";
  const helperClass = isDark ? "text-xs text-paper/70" : "text-xs text-ink/65";

  return (
    <form onSubmit={handleSubmit} className={panelClass}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className={`text-sm font-semibold ${isDark ? "text-paper" : "text-ink"}`}>細かく探す</p>
          <p className={helperClass}>責任レベル、予算、締切を指定できます。</p>
        </div>
        <p className={`text-xs font-medium ${isDark ? "text-paper/85" : "text-ink/70"}`}>現在 {resultCount}件</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <label className="col-span-1 flex flex-col gap-1.5">
          <span className={labelClass}>責任レベル 最小</span>
          <select value={form.commitmentMin} onChange={(event) => updateField("commitmentMin", event.target.value)} className={inputClass}>
            <option value="">指定なし</option>
            {commitmentOptions.map((level) => (
              <option key={`min-${level}`} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>

        <label className="col-span-1 flex flex-col gap-1.5">
          <span className={labelClass}>責任レベル 最大</span>
          <select value={form.commitmentMax} onChange={(event) => updateField("commitmentMax", event.target.value)} className={inputClass}>
            <option value="">指定なし</option>
            {commitmentOptions.map((level) => (
              <option key={`max-${level}`} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>

        <label className="col-span-1 flex flex-col gap-1.5">
          <span className={labelClass}>予算 下限</span>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            step="1000"
            value={form.budgetMin}
            onChange={(event) => updateField("budgetMin", event.target.value)}
            className={inputClass}
            placeholder="例: 50000"
          />
        </label>

        <label className="col-span-1 flex flex-col gap-1.5">
          <span className={labelClass}>予算 上限</span>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            step="1000"
            value={form.budgetMax}
            onChange={(event) => updateField("budgetMax", event.target.value)}
            className={inputClass}
            placeholder="例: 150000"
          />
        </label>

        <label className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
          <span className={labelClass}>締切 〜 いつまで</span>
          <input
            type="date"
            value={form.deadlineUntil}
            onChange={(event) => updateField("deadlineUntil", event.target.value)}
            className={inputClass}
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button
          type="submit"
          className={`tap-target tap-feedback inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-sm font-semibold leading-none ${
            isDark ? "bg-coral text-paper" : "bg-ink text-paper"
          }`}
        >
          条件を適用
        </button>
        <button
          type="button"
          onClick={onClear}
          className={`tap-target tap-feedback inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-sm font-semibold leading-none ${
            isDark ? "bg-paper/15 text-paper" : "bg-ink/10 text-ink"
          }`}
        >
          条件をクリア
        </button>
      </div>

      <div className="mt-3 min-h-5">
        {hasFilters ? (
          <div className="flex flex-wrap gap-2">
            {summaries.map((summary) => (
              <span
                key={summary}
                className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-[11px] font-medium leading-none ${
                  isDark ? "bg-paper text-ink" : "bg-paper text-ink shadow-sm"
                }`}
              >
                {summary}
              </span>
            ))}
          </div>
        ) : (
          <p className={helperClass}>例: 責任レベル5〜6、予算5万〜15万円、締切4月末まで</p>
        )}
      </div>
    </form>
  );
}
