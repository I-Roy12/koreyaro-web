import type { ProjectCardData } from "@/lib/types";

export type QuickFilterId = "high_commitment" | "budget_friendly" | "deadline_soon" | "online_ok" | "advice_ok";

export const QUICK_FILTER_QUERY_KEY = "qf";

export type QuickFilter = {
  id: QuickFilterId;
  label: string;
  apply: (project: ProjectCardData) => boolean;
};

function parseDeadlineValue(deadline: string): number {
  const timestamp = Date.parse(deadline);
  return Number.isFinite(timestamp) ? timestamp : Number.NaN;
}

export function isSoonDeadline(deadline: string, withinDays: number): boolean {
  const deadlineTimestamp = parseDeadlineValue(deadline);
  if (!Number.isFinite(deadlineTimestamp)) return false;

  const now = Date.now();
  const diff = deadlineTimestamp - now;
  if (diff < 0) return false;
  return diff <= withinDays * 24 * 60 * 60 * 1000;
}

export function isOnlineFriendly(project: ProjectCardData): boolean {
  const source = `${project.title} ${project.summary} ${project.category}`.toLowerCase();
  if (source.includes("オンライン") || source.includes("remote")) return true;
  return project.category === "開発" || project.category === "マーケ";
}

export const quickFilters: QuickFilter[] = [
  { id: "high_commitment", label: "高責任", apply: (project) => project.requiredCommitmentLevel >= 8 },
  { id: "budget_friendly", label: "低予算", apply: (project) => project.budgetYen > 0 && project.budgetYen <= 100000 },
  { id: "deadline_soon", label: "締切近い", apply: (project) => isSoonDeadline(project.deadline, 14) },
  { id: "online_ok", label: "オンライン可", apply: (project) => isOnlineFriendly(project) },
  { id: "advice_ok", label: "相談可", apply: (project) => project.allowsAdvice }
];

export function normalizeQuickFilterQuery(value: string | null): QuickFilterId | null {
  if (!value) return null;
  return quickFilters.some((filter) => filter.id === value) ? (value as QuickFilterId) : null;
}
