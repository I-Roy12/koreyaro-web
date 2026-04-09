import assert from "node:assert/strict";
import test from "node:test";

const quickFiltersModule = (await import("../lib/projects/quick-filters")) as typeof import("../lib/projects/quick-filters");
const { QUICK_FILTER_QUERY_KEY, normalizeQuickFilterQuery, quickFilters, isOnlineFriendly, isSoonDeadline } = quickFiltersModule;

const baseProject = {
  id: "p-test",
  title: "テスト案件",
  summary: "概要",
  category: "イベント",
  region: "東京都",
  budgetYen: 120000,
  deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  requiredCommitmentLevel: 5,
  status: "open" as const,
  allowsAdvice: false,
  cover: "/images/sample.jpg"
};

test("quick filter query key is qf", () => {
  assert.equal(QUICK_FILTER_QUERY_KEY, "qf");
});

test("normalizeQuickFilterQuery keeps only supported ids", () => {
  assert.equal(normalizeQuickFilterQuery("online_ok"), "online_ok");
  assert.equal(normalizeQuickFilterQuery("unknown"), null);
  assert.equal(normalizeQuickFilterQuery(null), null);
});

test("isOnlineFriendly detects keyword and category", () => {
  assert.equal(isOnlineFriendly({ ...baseProject, summary: "オンラインで進行します" }), true);
  assert.equal(isOnlineFriendly({ ...baseProject, category: "開発" }), true);
  assert.equal(isOnlineFriendly({ ...baseProject, summary: "現地のみ", category: "イベント" }), false);
});

test("isSoonDeadline matches future within days only", () => {
  const soon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const far = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const past = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

  assert.equal(isSoonDeadline(soon, 14), true);
  assert.equal(isSoonDeadline(far, 14), false);
  assert.equal(isSoonDeadline(past, 14), false);
  assert.equal(isSoonDeadline("invalid-date", 14), false);
});

test("each quick filter applies expected condition", () => {
  const filters = new Map(quickFilters.map((filter) => [filter.id, filter]));

  assert.equal(
    filters.get("high_commitment")?.apply({ ...baseProject, requiredCommitmentLevel: 8 }),
    true
  );
  assert.equal(
    filters.get("budget_friendly")?.apply({ ...baseProject, budgetYen: 90000 }),
    true
  );
  assert.equal(
    filters.get("deadline_soon")?.apply({ ...baseProject, deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString() }),
    true
  );
  assert.equal(
    filters.get("online_ok")?.apply({ ...baseProject, summary: "Remote でもOK" }),
    true
  );
  assert.equal(
    filters.get("advice_ok")?.apply({ ...baseProject, allowsAdvice: true }),
    true
  );
});
