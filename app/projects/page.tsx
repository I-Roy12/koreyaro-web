import { ProjectsListClient } from "@/components/projects-list-client";
import { listProjects } from "@/lib/projects/mock-project-store";
import { normalizeRegionQuery, REGION_ALL } from "@/lib/projects/regions";

export const dynamic = "force-dynamic";

type PageSearchParams = {
  region?: string | string[];
};

type ProjectsPageProps = {
  searchParams?: Promise<PageSearchParams>;
};

function firstParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function ProjectsPage({ searchParams }: ProjectsPageProps) {
  const resolved = (await searchParams) ?? {};
  const region = normalizeRegionQuery(firstParam(resolved.region));
  const items = await listProjects({ region: region === REGION_ALL ? undefined : region });

  return <ProjectsListClient initialItems={items} />;
}
