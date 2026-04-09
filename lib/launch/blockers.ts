export type LaunchBlocker = {
  sectionId: string;
  sectionLabel: string;
  itemId: string;
  itemLabel: string;
  hint: string;
};

export type LaunchBlockerSummary = {
  sectionId: string;
  sectionLabel: string;
  count: number;
};

export type LaunchSectionFixAction = {
  href: string;
  label: string;
};

type LaunchReadinessItemLike = {
  id?: string;
  label?: string;
  ready?: boolean;
  required?: boolean;
  hint?: string;
};

type LaunchReadinessSectionLike = {
  id?: string;
  label?: string;
  items?: LaunchReadinessItemLike[];
};

type LaunchReadinessLike = {
  redacted?: boolean;
  sections?: LaunchReadinessSectionLike[];
};

export function collectRequiredLaunchBlockers(readiness: LaunchReadinessLike | null | undefined): LaunchBlocker[] {
  if (!readiness || readiness.redacted || !Array.isArray(readiness.sections)) {
    return [];
  }

  const blockers: LaunchBlocker[] = [];
  for (const section of readiness.sections) {
    const sectionId = typeof section.id === "string" ? section.id : "unknown";
    const sectionLabel = typeof section.label === "string" ? section.label : "未分類";
    const items = Array.isArray(section.items) ? section.items : [];
    for (const item of items) {
      if (item.required !== true || item.ready === true) {
        continue;
      }
      blockers.push({
        sectionId,
        sectionLabel,
        itemId: typeof item.id === "string" ? item.id : "unknown",
        itemLabel: typeof item.label === "string" ? item.label : "未設定項目",
        hint: typeof item.hint === "string" ? item.hint : "この項目を設定してください。"
      });
    }
  }

  return blockers;
}

export function summarizeLaunchBlockers(blockers: LaunchBlocker[]): LaunchBlockerSummary[] {
  const counts = new Map<string, LaunchBlockerSummary>();

  for (const blocker of blockers) {
    const key = blocker.sectionId;
    const current = counts.get(key);
    if (current) {
      current.count += 1;
    } else {
      counts.set(key, {
        sectionId: blocker.sectionId,
        sectionLabel: blocker.sectionLabel,
        count: 1
      });
    }
  }

  return [...counts.values()].sort((a, b) => b.count - a.count || a.sectionLabel.localeCompare(b.sectionLabel));
}

export function getLaunchSectionFixAction(sectionId: string): LaunchSectionFixAction | null {
  if (sectionId === "payments") {
    return { href: "/payments/setup", label: "決済設定へ" };
  }
  if (sectionId === "auth") {
    return { href: "/launch/setup-guide#auth", label: "認証設定ガイドへ" };
  }
  if (sectionId === "data") {
    return { href: "/launch/setup-guide#data", label: "データ設定ガイドへ" };
  }
  if (sectionId === "legal") {
    return { href: "/legal", label: "法務ページへ" };
  }
  return null;
}
