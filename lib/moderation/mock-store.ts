import { randomUUID } from "crypto";

export type ModerationTargetType = "project" | "message" | "user" | "advice_session";
export type ModerationReportStatus = "open" | "reviewing" | "resolved";

export type ModerationReport = {
  id: string;
  reporterUserId: string;
  reporterName: string;
  reporterEmail: string;
  targetType: ModerationTargetType;
  targetId: string;
  reason: string;
  details: string | null;
  status: ModerationReportStatus;
  createdAt: string;
};

export type UserBlock = {
  blockerUserId: string;
  blockedUserId: string;
  createdAt: string;
};

type ModerationStore = {
  reports: ModerationReport[];
  blocksByUser: Map<string, Map<string, UserBlock>>;
};

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroModerationStore: ModerationStore | undefined;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getStore(): ModerationStore {
  if (!globalThis.__koreyaroModerationStore) {
    globalThis.__koreyaroModerationStore = {
      reports: [],
      blocksByUser: new Map<string, Map<string, UserBlock>>()
    };
  }
  return globalThis.__koreyaroModerationStore;
}

export function createModerationReport(input: {
  reporterUserId: string;
  reporterName: string;
  reporterEmail: string;
  targetType: ModerationTargetType;
  targetId: string;
  reason: string;
  details?: string;
}): ModerationReport {
  const store = getStore();
  const report: ModerationReport = {
    id: randomUUID(),
    reporterUserId: input.reporterUserId,
    reporterName: input.reporterName,
    reporterEmail: input.reporterEmail,
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
    details: input.details?.trim() ? input.details.trim() : null,
    status: "open",
    createdAt: nowIso()
  };
  store.reports.unshift(report);
  return report;
}

export function listModerationReports(options: { status?: ModerationReportStatus; limit?: number } = {}): ModerationReport[] {
  const store = getStore();
  const status = options.status;
  const limit = Math.max(1, Math.min(200, options.limit ?? 50));

  const items = status ? store.reports.filter((report) => report.status === status) : [...store.reports];
  return items.slice(0, limit);
}

export function updateModerationReportStatus(input: {
  reportId: string;
  status: ModerationReportStatus;
}): ModerationReport | null {
  const store = getStore();
  const index = store.reports.findIndex((report) => report.id === input.reportId);
  if (index < 0) return null;

  const current = store.reports[index];
  if (!current) return null;

  const updated: ModerationReport = {
    ...current,
    status: input.status
  };
  store.reports[index] = updated;
  return updated;
}

function getOrCreateBlockMap(blockerUserId: string): Map<string, UserBlock> {
  const store = getStore();
  let existing = store.blocksByUser.get(blockerUserId);
  if (!existing) {
    existing = new Map<string, UserBlock>();
    store.blocksByUser.set(blockerUserId, existing);
  }
  return existing;
}

export function listBlockedUsers(blockerUserId: string): UserBlock[] {
  const store = getStore();
  const map = store.blocksByUser.get(blockerUserId);
  if (!map) return [];
  return Array.from(map.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function createUserBlock(input: { blockerUserId: string; blockedUserId: string }): { block: UserBlock; created: boolean } {
  const map = getOrCreateBlockMap(input.blockerUserId);
  const existing = map.get(input.blockedUserId);
  if (existing) {
    return { block: existing, created: false };
  }

  const block: UserBlock = {
    blockerUserId: input.blockerUserId,
    blockedUserId: input.blockedUserId,
    createdAt: nowIso()
  };
  map.set(input.blockedUserId, block);
  return { block, created: true };
}

export function removeUserBlock(input: { blockerUserId: string; blockedUserId: string }): boolean {
  const store = getStore();
  const map = store.blocksByUser.get(input.blockerUserId);
  if (!map) return false;

  const deleted = map.delete(input.blockedUserId);
  if (map.size === 0) {
    store.blocksByUser.delete(input.blockerUserId);
  }
  return deleted;
}
