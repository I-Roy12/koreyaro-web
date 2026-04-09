import type { ProjectCardData } from "@/lib/types";

export const DETAIL_FILTER_QUERY_KEYS = {
  commitmentMin: "commitmentMin",
  commitmentMax: "commitmentMax",
  budgetMin: "budgetMin",
  budgetMax: "budgetMax",
  deadlineUntil: "deadlineUntil"
} as const;

export type DetailedProjectFilters = {
  commitmentMin: number | null;
  commitmentMax: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  deadlineUntil: string | null;
};

function toPositiveInteger(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function toCommitmentLevel(value: string | null): number | null {
  const parsed = toPositiveInteger(value);
  if (parsed === null) return null;
  if (parsed < 1 || parsed > 10) return null;
  return parsed;
}

function normalizeDeadlineUntil(value: string | null): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T23:59:59`);
  return Number.isFinite(timestamp) ? value : null;
}

type SearchParamSource = {
  get: (key: string) => string | null;
};

export function normalizeDetailedProjectFilters(source: SearchParamSource): DetailedProjectFilters {
  const commitmentMin = toCommitmentLevel(source.get(DETAIL_FILTER_QUERY_KEYS.commitmentMin));
  const commitmentMax = toCommitmentLevel(source.get(DETAIL_FILTER_QUERY_KEYS.commitmentMax));
  const budgetMin = toPositiveInteger(source.get(DETAIL_FILTER_QUERY_KEYS.budgetMin));
  const budgetMax = toPositiveInteger(source.get(DETAIL_FILTER_QUERY_KEYS.budgetMax));

  const normalizedCommitmentMin =
    commitmentMin !== null && commitmentMax !== null ? Math.min(commitmentMin, commitmentMax) : commitmentMin;
  const normalizedCommitmentMax =
    commitmentMin !== null && commitmentMax !== null ? Math.max(commitmentMin, commitmentMax) : commitmentMax;
  const normalizedBudgetMin = budgetMin !== null && budgetMax !== null ? Math.min(budgetMin, budgetMax) : budgetMin;
  const normalizedBudgetMax = budgetMin !== null && budgetMax !== null ? Math.max(budgetMin, budgetMax) : budgetMax;

  return {
    commitmentMin: normalizedCommitmentMin,
    commitmentMax: normalizedCommitmentMax,
    budgetMin: normalizedBudgetMin,
    budgetMax: normalizedBudgetMax,
    deadlineUntil: normalizeDeadlineUntil(source.get(DETAIL_FILTER_QUERY_KEYS.deadlineUntil))
  };
}

export function hasDetailedProjectFilters(filters: DetailedProjectFilters): boolean {
  return Object.values(filters).some((value) => value !== null);
}

function parseProjectDeadline(deadline: string): number {
  if (!deadline || deadline === "未設定") return Number.NaN;
  return Date.parse(`${deadline}T23:59:59`);
}

export function matchesDetailedProjectFilters(project: ProjectCardData, filters: DetailedProjectFilters): boolean {
  if (filters.commitmentMin !== null && project.requiredCommitmentLevel < filters.commitmentMin) {
    return false;
  }
  if (filters.commitmentMax !== null && project.requiredCommitmentLevel > filters.commitmentMax) {
    return false;
  }
  if (filters.budgetMin !== null && project.budgetYen < filters.budgetMin) {
    return false;
  }
  if (filters.budgetMax !== null && project.budgetYen > filters.budgetMax) {
    return false;
  }
  if (filters.deadlineUntil !== null) {
    const projectDeadline = parseProjectDeadline(project.deadline);
    const limit = Date.parse(`${filters.deadlineUntil}T23:59:59`);
    if (!Number.isFinite(projectDeadline) || !Number.isFinite(limit) || projectDeadline > limit) {
      return false;
    }
  }
  return true;
}

export function applyDetailedProjectFilters(items: ProjectCardData[], filters: DetailedProjectFilters): ProjectCardData[] {
  if (!hasDetailedProjectFilters(filters)) return items;
  return items.filter((project) => matchesDetailedProjectFilters(project, filters));
}

export function applyDetailedFiltersToSearchParams(params: URLSearchParams, filters: DetailedProjectFilters): URLSearchParams {
  const next = new URLSearchParams(params.toString());

  const entries: Array<[keyof typeof DETAIL_FILTER_QUERY_KEYS, number | string | null]> = [
    ["commitmentMin", filters.commitmentMin],
    ["commitmentMax", filters.commitmentMax],
    ["budgetMin", filters.budgetMin],
    ["budgetMax", filters.budgetMax],
    ["deadlineUntil", filters.deadlineUntil]
  ];

  for (const [key, value] of entries) {
    const queryKey = DETAIL_FILTER_QUERY_KEYS[key];
    if (value === null || value === "") {
      next.delete(queryKey);
    } else {
      next.set(queryKey, String(value));
    }
  }

  return next;
}

export function formatDetailedProjectFilterSummary(filters: DetailedProjectFilters): string[] {
  const parts: string[] = [];

  if (filters.commitmentMin !== null || filters.commitmentMax !== null) {
    if (filters.commitmentMin !== null && filters.commitmentMax !== null && filters.commitmentMin === filters.commitmentMax) {
      parts.push(`責任レベル ${filters.commitmentMin}`);
    } else if (filters.commitmentMin !== null && filters.commitmentMax !== null) {
      parts.push(`責任レベル ${filters.commitmentMin}〜${filters.commitmentMax}`);
    } else if (filters.commitmentMin !== null) {
      parts.push(`責任レベル ${filters.commitmentMin}以上`);
    } else if (filters.commitmentMax !== null) {
      parts.push(`責任レベル ${filters.commitmentMax}以下`);
    }
  }

  if (filters.budgetMin !== null || filters.budgetMax !== null) {
    if (filters.budgetMin !== null && filters.budgetMax !== null) {
      parts.push(`予算 ¥${filters.budgetMin.toLocaleString("ja-JP")}〜¥${filters.budgetMax.toLocaleString("ja-JP")}`);
    } else if (filters.budgetMin !== null) {
      parts.push(`予算 ¥${filters.budgetMin.toLocaleString("ja-JP")}以上`);
    } else if (filters.budgetMax !== null) {
      parts.push(`予算 ¥${filters.budgetMax.toLocaleString("ja-JP")}以下`);
    }
  }

  if (filters.deadlineUntil !== null) {
    parts.push(`締切 ${filters.deadlineUntil}まで`);
  }

  return parts;
}
