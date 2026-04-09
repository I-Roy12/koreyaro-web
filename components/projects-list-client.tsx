"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DetailedProjectFiltersPanel } from "@/components/detailed-project-filters";
import { LoadStateCard } from "@/components/load-state-card";
import { ProjectCard } from "@/components/project-card";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { useLoadGuard } from "@/lib/client/use-load-guard";
import {
  applyDetailedFiltersToSearchParams,
  applyDetailedProjectFilters,
  formatDetailedProjectFilterSummary,
  hasDetailedProjectFilters,
  normalizeDetailedProjectFilters,
  type DetailedProjectFilters
} from "@/lib/projects/detail-filters";
import { buildProjectLanes } from "@/lib/projects/derived-lanes";
import { normalizeQuickFilterQuery, quickFilters, QUICK_FILTER_QUERY_KEY, type QuickFilterId } from "@/lib/projects/quick-filters";
import { matchesRegion, normalizeRegionQuery, PREFECTURES, REGION_ALL, RegionFilter } from "@/lib/projects/regions";
import { ProjectCardData } from "@/lib/types";

type ProjectsResponse = {
  items?: ProjectCardData[];
  error?: { message?: string };
};

type ProjectsListClientProps = {
  initialItems?: ProjectCardData[];
};

function uniqueProjects(items: ProjectCardData[]): ProjectCardData[] {
  const map = new Map<string, ProjectCardData>();
  for (const item of items) {
    if (!map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return [...map.values()];
}

function buildProjectsHref(
  lane: string | null,
  region: RegionFilter,
  quickFilter: QuickFilterId | null,
  detailedFilters: DetailedProjectFilters
): string {
  const params = applyDetailedFiltersToSearchParams(new URLSearchParams(), detailedFilters);
  if (lane) {
    params.set("lane", lane);
  }
  if (region !== REGION_ALL) {
    params.set("region", region);
  }
  if (quickFilter) {
    params.set(QUICK_FILTER_QUERY_KEY, quickFilter);
  }

  const query = params.toString();
  return query ? `/projects?${query}` : "/projects";
}

function buildHomeHref(region: RegionFilter, quickFilter: QuickFilterId | null, detailedFilters: DetailedProjectFilters): string {
  const params = applyDetailedFiltersToSearchParams(new URLSearchParams(), detailedFilters);
  if (region !== REGION_ALL) {
    params.set("region", region);
  }
  if (quickFilter) {
    params.set(QUICK_FILTER_QUERY_KEY, quickFilter);
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export function ProjectsListClient({ initialItems = [] }: ProjectsListClientProps) {
  const router = useRouter();
  const pathname = usePathname() ?? "/projects";
  const searchParams = useSearchParams();
  const selectedRegion = normalizeRegionQuery(searchParams.get("region"));
  const selectedLaneKey = searchParams.get("lane");
  const selectedQuickFilter = normalizeQuickFilterQuery(searchParams.get(QUICK_FILTER_QUERY_KEY));
  const detailedFilters = useMemo(() => normalizeDetailedProjectFilters(searchParams), [searchParams]);

  const [items, setItems] = useState<ProjectCardData[]>(initialItems);
  const [reloadToken, setReloadToken] = useState(0);
  const itemsRef = useRef<ProjectCardData[]>(initialItems);
  const {
    loading,
    errorMessage,
    setLoading,
    setErrorMessage,
    clearErrorMessage,
    startTimeoutMonitor,
    clearTimeoutMonitor,
    resolveErrorMessage
  } = useLoadGuard({ initialLoading: initialItems.length === 0 });

  useEffect(() => {
    setItems(initialItems);
    itemsRef.current = initialItems;
    setLoading(initialItems.length === 0);
  }, [initialItems, setLoading]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    let cancelled = false;
    const hasItems = itemsRef.current.length > 0;

    async function loadProjects() {
      if (!hasItems) {
        setLoading(true);
      }
      clearErrorMessage();
      startTimeoutMonitor();

      try {
        const endpoint = `/api/projects?region=${encodeURIComponent(selectedRegion)}`;
        const { response, data: json } = await fetchJsonWithTimeout<ProjectsResponse>(endpoint, {
          cache: "no-store"
        });

        if (!response.ok || !Array.isArray(json.items)) {
          throw new Error(json.error?.message ?? "プロジェクト一覧の取得に失敗しました");
        }

        if (cancelled) return;
        setItems(json.items.filter((project) => matchesRegion(project, selectedRegion)));
      } catch (error) {
        if (cancelled) return;
        setItems([]);
        setErrorMessage(resolveErrorMessage(error));
      } finally {
        clearTimeoutMonitor();
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadProjects();

    return () => {
      cancelled = true;
      clearTimeoutMonitor();
    };
  }, [clearErrorMessage, clearTimeoutMonitor, reloadToken, resolveErrorMessage, selectedRegion, setErrorMessage, setLoading, startTimeoutMonitor]);

  const filteredItems = useMemo(() => {
    const quickFilteredItems = (() => {
      if (!selectedQuickFilter) return items;
      const targetFilter = quickFilters.find((filter) => filter.id === selectedQuickFilter);
      if (!targetFilter) return items;
      return items.filter((project) => targetFilter.apply(project));
    })();
    return applyDetailedProjectFilters(quickFilteredItems, detailedFilters);
  }, [detailedFilters, items, selectedQuickFilter]);
  const lanes = useMemo(() => buildProjectLanes(filteredItems), [filteredItems]);
  const selectedLane = selectedLaneKey ? lanes.find((item) => item.key === selectedLaneKey) : null;
  const allProjects = uniqueProjects(lanes.flatMap((item) => item.projects));
  const projects = selectedLane ? selectedLane.projects : allProjects;
  const selectedQuickFilterLabel = quickFilters.find((filter) => filter.id === selectedQuickFilter)?.label ?? null;
  const detailedFilterSummary = useMemo(() => formatDetailedProjectFilterSummary(detailedFilters), [detailedFilters]);
  const hasAdvancedFilters = hasDetailedProjectFilters(detailedFilters);
  const hasAnyFilters = Boolean(selectedQuickFilter) || hasAdvancedFilters;
  const activeChipClass = "bg-ink text-paper ring-2 ring-ink/25 shadow-[0_6px_16px_rgba(23,23,23,0.18)]";
  const inactiveChipClass = "bg-ink/10 text-ink hover:bg-ink/15";

  function updateDetailedFilters(nextFilters: DetailedProjectFilters) {
    const nextParams = applyDetailedFiltersToSearchParams(new URLSearchParams(searchParams.toString()), nextFilters);
    const query = nextParams.toString();
    const href = query ? `${pathname}?${query}` : pathname;
    router.replace(href, { scroll: false });
  }

  function clearDetailedFilters() {
    updateDetailedFilters({
      commitmentMin: null,
      commitmentMax: null,
      budgetMin: null,
      budgetMax: null,
      deadlineUntil: null
    });
  }

  return (
    <main className="space-y-4 sm:space-y-5">
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="flex items-start justify-between gap-3 sm:flex-nowrap">
          <div className="min-w-0">
            <h2 className="font-[var(--font-heading)] text-2xl font-semibold">プロジェクト一覧</h2>
            <p className="min-h-5 text-sm text-ink/70">
              {selectedLane ? `表示中: ${selectedLane.title}` : "全件表示"}
              {selectedQuickFilterLabel ? ` / 条件: ${selectedQuickFilterLabel}` : ""} ({projects.length}件)
            </p>
          </div>
          <Link
            href={buildHomeHref(selectedRegion, selectedQuickFilter, detailedFilters)}
            scroll={false}
            className="tap-target tap-feedback inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
          >
            ホームへ戻る
          </Link>
        </div>

        <div className="mt-2 min-h-5">
          {hasAnyFilters ? (
            <p className="text-xs font-medium text-ink/70">
              絞り込み中:
              {selectedQuickFilterLabel ? ` ${selectedQuickFilterLabel}` : ""}
              {detailedFilterSummary.length > 0 ? ` / ${detailedFilterSummary.join(" / ")}` : ""} ({projects.length}件)
            </p>
          ) : (
            <p className="text-xs text-ink/60">上のボタンはざっくり条件、下の詳細条件では細かく絞り込めます。</p>
          )}
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold text-ink/70">ざっくり条件で探す</p>
          <div className="flex flex-wrap gap-2">
            {quickFilters.map((filter) => {
              const nextQuickFilter = selectedQuickFilter === filter.id ? null : filter.id;
              return (
                <Link
                  key={filter.id}
                  href={buildProjectsHref(selectedLaneKey, selectedRegion, nextQuickFilter, detailedFilters)}
                  scroll={false}
                  replace
                  prefetch={false}
                  aria-current={selectedQuickFilter === filter.id ? "page" : undefined}
                  className={`tap-target tap-feedback inline-flex items-center justify-center rounded-full border px-3 py-2 text-xs font-medium leading-none transition ${
                    selectedQuickFilter === filter.id ? "border-ink/30 bg-ink text-paper" : "border-ink/20 bg-paper text-ink hover:bg-ink/5"
                  }`}
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href={buildProjectsHref(null, selectedRegion, selectedQuickFilter, detailedFilters)}
            scroll={false}
            replace
            prefetch={false}
            aria-current={!selectedLane ? "page" : undefined}
            className={`tap-target tap-feedback inline-flex items-center justify-center rounded-full px-3 py-2 text-xs font-semibold leading-none transition ${
              !selectedLane ? activeChipClass : inactiveChipClass
            }`}
          >
            すべて
          </Link>
          {lanes.map((item) => (
              <Link
                key={item.key}
                href={buildProjectsHref(item.key, selectedRegion, selectedQuickFilter, detailedFilters)}
                scroll={false}
                replace
                prefetch={false}
              aria-current={selectedLane?.key === item.key ? "page" : undefined}
              className={`tap-target tap-feedback inline-flex items-center justify-center rounded-full px-3 py-2 text-xs font-semibold leading-none transition ${
                selectedLane?.key === item.key ? activeChipClass : inactiveChipClass
              }`}
            >
              {item.title}
            </Link>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold text-ink/70">地域で絞り込み</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Link
              href={buildProjectsHref(selectedLaneKey, REGION_ALL, selectedQuickFilter, detailedFilters)}
              scroll={false}
              replace
              prefetch={false}
              aria-current={selectedRegion === REGION_ALL ? "page" : undefined}
              className={`tap-target tap-feedback inline-flex shrink-0 items-center justify-center rounded-full px-3 py-2 text-xs font-semibold leading-none transition ${
                selectedRegion === REGION_ALL ? activeChipClass : inactiveChipClass
              }`}
            >
              全国
            </Link>
            {PREFECTURES.map((prefecture) => (
              <Link
                key={prefecture}
                href={buildProjectsHref(selectedLaneKey, prefecture, selectedQuickFilter, detailedFilters)}
                scroll={false}
                replace
                prefetch={false}
                aria-current={selectedRegion === prefecture ? "page" : undefined}
                className={`tap-target tap-feedback inline-flex shrink-0 items-center justify-center rounded-full px-3 py-2 text-xs font-semibold leading-none transition ${
                  selectedRegion === prefecture ? activeChipClass : inactiveChipClass
                }`}
              >
                {prefecture}
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <DetailedProjectFiltersPanel
            filters={detailedFilters}
            resultCount={projects.length}
            onApply={updateDetailedFilters}
            onClear={clearDetailedFilters}
          />
        </div>
      </section>

      {loading ? (
        <LoadStateCard
          mode="loading"
          message="プロジェクトを読み込み中です..."
          onRetry={() => setReloadToken((previous) => previous + 1)}
        />
      ) : errorMessage ? (
        <LoadStateCard mode="error" message={errorMessage} onRetry={() => setReloadToken((previous) => previous + 1)} />
      ) : hasAnyFilters && projects.length === 0 ? (
        <section className="rounded-2xl bg-white p-5 shadow-card">
          <p className="text-sm font-semibold text-ink">該当するプロジェクトがありません。</p>
          <p className="mt-1 text-sm text-ink/70">条件を変えるか、絞り込みを解除してください。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {selectedQuickFilter ? (
              <Link
                href={buildProjectsHref(selectedLaneKey, selectedRegion, null, detailedFilters)}
                scroll={false}
                replace
                prefetch={false}
                className="tap-target tap-feedback inline-flex items-center justify-center rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold leading-none text-ink"
              >
                クイック条件を解除
              </Link>
            ) : null}
            {hasAdvancedFilters ? (
              <button
                type="button"
                onClick={clearDetailedFilters}
                className="tap-target tap-feedback inline-flex items-center justify-center rounded-full bg-ink px-4 py-2 text-sm font-semibold leading-none text-paper"
              >
                詳細条件をクリア
              </button>
            ) : null}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-white/72 p-3 shadow-card">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
