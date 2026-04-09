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

type HomeProjectsClientProps = {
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

function buildHomeHref(region: RegionFilter, activeQuickFilter: QuickFilterId | null, detailedFilters: DetailedProjectFilters): string {
  const params = applyDetailedFiltersToSearchParams(new URLSearchParams(), detailedFilters);
  if (region !== REGION_ALL) {
    params.set("region", region);
  }
  if (activeQuickFilter) {
    params.set(QUICK_FILTER_QUERY_KEY, activeQuickFilter);
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}

function buildProjectsHref(lane: string, region: RegionFilter, activeQuickFilter: QuickFilterId | null, detailedFilters: DetailedProjectFilters): string {
  const params = applyDetailedFiltersToSearchParams(new URLSearchParams(), detailedFilters);
  if (lane) {
    params.set("lane", lane);
  }
  if (region !== REGION_ALL) {
    params.set("region", region);
  }
  if (activeQuickFilter) {
    params.set(QUICK_FILTER_QUERY_KEY, activeQuickFilter);
  }

  const query = params.toString();
  return query ? `/projects?${query}` : "/projects";
}

export function HomeProjectsClient({ initialItems = [] }: HomeProjectsClientProps) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const selectedRegion = normalizeRegionQuery(searchParams.get("region"));
  const activeQuickFilter = normalizeQuickFilterQuery(searchParams.get(QUICK_FILTER_QUERY_KEY));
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
      if (!activeQuickFilter) return items;
      const targetFilter = quickFilters.find((filter) => filter.id === activeQuickFilter);
      if (!targetFilter) return items;
      return items.filter((project) => targetFilter.apply(project));
    })();

    return applyDetailedProjectFilters(quickFilteredItems, detailedFilters);
  }, [activeQuickFilter, detailedFilters, items]);
  const lanes = useMemo(() => buildProjectLanes(filteredItems), [filteredItems]);
  const selectedQuickFilter = useMemo(
    () => quickFilters.find((filter) => filter.id === activeQuickFilter) ?? null,
    [activeQuickFilter]
  );
  const focusedProjects = useMemo(() => uniqueProjects(filteredItems), [filteredItems]);
  const detailedFilterSummary = useMemo(() => formatDetailedProjectFilterSummary(detailedFilters), [detailedFilters]);
  const hasAdvancedFilters = hasDetailedProjectFilters(detailedFilters);
  const hasAnyFilters = Boolean(selectedQuickFilter) || hasAdvancedFilters;
  const activeChipClass = "bg-paper text-ink ring-2 ring-paper/70 shadow-[0_6px_16px_rgba(0,0,0,0.2)]";
  const inactiveChipClass = "bg-paper/10 text-paper hover:bg-paper/20";

  function updateQuickFilter(next: QuickFilterId | null) {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (next) {
      nextParams.set(QUICK_FILTER_QUERY_KEY, next);
    } else {
      nextParams.delete(QUICK_FILTER_QUERY_KEY);
    }
    const query = nextParams.toString();
    const href = query ? `${pathname}?${query}` : pathname;
    router.replace(href, { scroll: false });
  }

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
    <main className="space-y-6 sm:space-y-8">
      <section className="rounded-3xl bg-ink p-5 text-paper sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-[var(--font-heading)] text-2xl">やりたいことを、今すぐ動かす。</h2>
            <p className="mt-2 max-w-2xl text-sm text-paper/80">
              YouTubeのように一覧から探しつつ、責任レベルや予算、締切を見て判断できるホーム。
            </p>
          </div>
          <Link
            href="/projects/new"
            className="tap-target tap-feedback inline-flex w-fit items-center rounded-full bg-coral px-4 py-2 text-sm font-semibold text-paper"
          >
            新しく募集する
          </Link>
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold text-paper/80">ざっくり条件で探す</p>
          <div className="flex flex-wrap gap-2">
            {quickFilters.map((filter) => (
              <button
                key={filter.id}
                type="button"
                aria-pressed={activeQuickFilter === filter.id}
                onClick={() => updateQuickFilter(activeQuickFilter === filter.id ? null : filter.id)}
                className={`tap-target tap-feedback inline-flex items-center justify-center rounded-full border px-3 py-2 text-xs font-medium leading-none transition ${
                  activeQuickFilter === filter.id ? "border-paper/80 bg-paper text-ink" : "border-paper/30 bg-paper/10 text-paper hover:bg-paper/20"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 min-h-5">
          {selectedQuickFilter || hasAdvancedFilters ? (
            <p className="text-xs font-medium text-paper/85">
              絞り込み中:
              {selectedQuickFilter ? ` ${selectedQuickFilter.label}` : ""}
              {detailedFilterSummary.length > 0 ? ` / ${detailedFilterSummary.join(" / ")}` : ""} ({focusedProjects.length}件)
            </p>
          ) : (
            <p className="text-xs text-paper/70">上のボタンはざっくり条件、下の詳細条件では細かく絞り込めます。</p>
          )}
        </div>

        <div className="mt-3 space-y-2">
          <p className="text-xs font-semibold text-paper/80">地域で絞り込み</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Link
              href={buildHomeHref(REGION_ALL, activeQuickFilter, detailedFilters)}
              replace
              scroll={false}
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
                href={buildHomeHref(prefecture, activeQuickFilter, detailedFilters)}
                replace
                scroll={false}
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
            resultCount={focusedProjects.length}
            onApply={updateDetailedFilters}
            onClear={clearDetailedFilters}
            tone="dark"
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
      ) : hasAnyFilters && focusedProjects.length === 0 ? (
        <section className="rounded-2xl bg-white p-5 shadow-card">
          <p className="text-sm font-semibold text-ink">該当するプロジェクトがありません。</p>
          <p className="mt-1 text-sm text-ink/70">条件を変えるか、絞り込みを解除してください。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {selectedQuickFilter ? (
              <button
                type="button"
                onClick={() => updateQuickFilter(null)}
                className="tap-target tap-feedback inline-flex items-center justify-center rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold leading-none text-ink"
              >
                クイック条件を解除
              </button>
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
      ) : hasAnyFilters ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-[var(--font-heading)] text-xl font-semibold">条件に合うプロジェクト</h3>
            <div className="flex flex-wrap gap-2">
              {selectedQuickFilter ? (
                <button
                  type="button"
                  onClick={() => updateQuickFilter(null)}
                  className="tap-target tap-feedback inline-flex items-center justify-center rounded-full bg-ink/10 px-3 py-2 text-xs font-semibold leading-none text-ink"
                >
                  クイック条件を解除
                </button>
              ) : null}
              {hasAdvancedFilters ? (
                <button
                  type="button"
                  onClick={clearDetailedFilters}
                  className="tap-target tap-feedback inline-flex items-center justify-center rounded-full bg-ink px-3 py-2 text-xs font-semibold leading-none text-paper"
                >
                  詳細条件をクリア
                </button>
              ) : null}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {focusedProjects.map((project) => (
              <ProjectCard key={`focused-${project.id}`} project={project} />
            ))}
          </div>
        </section>
      ) : (
        lanes.map((lane) => (
          <section key={lane.key} className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-[var(--font-heading)] text-xl font-semibold">{lane.title}</h3>
              <Link
                href={buildProjectsHref(lane.key, selectedRegion, activeQuickFilter, detailedFilters)}
                className="tap-target tap-feedback inline-flex items-center text-sm font-medium text-mint"
              >
                もっと見る
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {lane.projects.map((project) => (
                <ProjectCard key={`${lane.key}-${project.id}`} project={project} />
              ))}
            </div>
          </section>
        ))
      )}
    </main>
  );
}
