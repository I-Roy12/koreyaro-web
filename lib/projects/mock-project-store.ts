import { randomUUID } from "crypto";
import { lanes } from "@/lib/mock-data";
import { DEMO_USER_EMAIL, DEMO_USER_ID, DEMO_USER_NAME } from "@/lib/auth/store";
import type { PublicUser } from "@/lib/auth/store";
import { ensureUsersAndProfiles } from "@/lib/repositories/supabase-identity";
import { withServerTimeout } from "@/lib/server/promise-timeout";
import { maybeGetServerSupabaseClient } from "@/lib/supabase/server";
import type { ProjectCardData, ProjectStatus } from "@/lib/types";
import { isSupportedRegion, normalizeRegionInput, REGION_ALL } from "@/lib/projects/regions";
import { ensureSeedProjectsPersisted } from "@/lib/projects/seed-project-persistence";

type ProjectStore = Map<string, ProjectCardData>;

type ProjectRow = {
  id: string;
  title: string;
  description: string;
  category: string | null;
  region: string | null;
  budget_yen: number | null;
  deadline: string | null;
  required_commitment_level: number;
  status: string;
};

type ProjectCreator = Pick<PublicUser, "id" | "name" | "email">;

const palette = [
  "linear-gradient(135deg, #f46036, #f0a202)",
  "linear-gradient(135deg, #1b998b, #2d3047)",
  "linear-gradient(135deg, #ff7f50, #1b998b)",
  "linear-gradient(135deg, #2d3047, #419d78)"
];
const SUPABASE_TIMEOUT_MS = 5_000;

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroProjectStore: ProjectStore | undefined;
}

function getMemoryStore(): ProjectStore {
  if (!globalThis.__koreyaroProjectStore) {
    const store = new Map<string, ProjectCardData>();
    const seeded = lanes.flatMap((lane) => lane.projects);

    for (const project of seeded) {
      if (!store.has(project.id)) {
        store.set(project.id, project);
      }
    }

    globalThis.__koreyaroProjectStore = store;
  }

  return globalThis.__koreyaroProjectStore;
}

function pickCover(projectId: string): string {
  const hash = [...projectId].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[hash % palette.length] ?? palette[0];
}

function mapStatus(status: string): ProjectStatus {
  if (status === "open" || status === "in_progress" || status === "completed") {
    return status;
  }
  return "completed";
}

function normalizePersistedRegion(value: unknown): string | undefined {
  const normalized = normalizeRegionInput(value);
  if (!normalized) return undefined;
  return isSupportedRegion(normalized) ? normalized : undefined;
}

function applyRegionFilter(projects: ProjectCardData[], region: string | undefined): ProjectCardData[] {
  const normalized = normalizeRegionInput(region);
  if (!normalized) return projects;
  if (normalized === REGION_ALL) return projects;
  return projects.filter((project) => project.region === normalized);
}

function toProjectCard(row: ProjectRow): ProjectCardData {
  const status = mapStatus(row.status);

  return {
    id: row.id,
    title: row.title,
    summary: row.description,
    category: row.category ?? "未分類",
    region: normalizePersistedRegion(row.region) ?? "未設定",
    budgetYen: row.budget_yen ?? 0,
    deadline: row.deadline ?? "未設定",
    requiredCommitmentLevel: row.required_commitment_level,
    status,
    allowsAdvice: status === "open",
    cover: pickCover(row.id)
  };
}

function buildProjectFromInput(id: string, input: {
  title: string;
  summary: string;
  budgetYen?: number;
  deadline?: string;
  category?: string;
  region?: string;
  requiredCommitmentLevel: number;
}): ProjectCardData {
  return {
    id,
    title: input.title,
    summary: input.summary,
    category: input.category?.trim() || "未分類",
    region: normalizePersistedRegion(input.region) ?? "未設定",
    budgetYen: input.budgetYen ?? 0,
    deadline: input.deadline ?? "未設定",
    requiredCommitmentLevel: input.requiredCommitmentLevel,
    status: "open",
    allowsAdvice: true,
    cover: pickCover(id)
  };
}

async function listProjectsFromSupabase(filter?: { region?: string }): Promise<ProjectCardData[]> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    return applyRegionFilter([...getMemoryStore().values()], filter?.region);
  }

  await withServerTimeout(ensureSeedProjectsPersisted(supabase), SUPABASE_TIMEOUT_MS, "projects seed timed out");

  const normalizedRegion = normalizeRegionInput(filter?.region);
  const regionFilter = normalizedRegion === REGION_ALL ? undefined : normalizedRegion;
  if (regionFilter && !isSupportedRegion(regionFilter)) {
    return [];
  }
  let query = supabase
    .from("projects")
    .select("id, title, description, category, region, budget_yen, deadline, required_commitment_level, status")
    .order("created_at", { ascending: true });
  if (regionFilter) {
    query = query.eq("region", regionFilter);
  }

  const { data, error } = await withServerTimeout(query, SUPABASE_TIMEOUT_MS, "projects query timed out");

  if (error) {
    throw new Error(`projects select failed: ${error.message}`);
  }

  const rows = (data ?? []) as ProjectRow[];
  return rows.map(toProjectCard);
}

async function getProjectByIdFromSupabase(id: string): Promise<ProjectCardData | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    return getMemoryStore().get(id) ?? null;
  }

  await withServerTimeout(ensureSeedProjectsPersisted(supabase), SUPABASE_TIMEOUT_MS, "project seed timed out");

  const { data, error } = await withServerTimeout(
    supabase
      .from("projects")
      .select("id, title, description, category, region, budget_yen, deadline, required_commitment_level, status")
      .eq("id", id)
      .maybeSingle(),
    SUPABASE_TIMEOUT_MS,
    "project detail query timed out"
  );

  if (error) {
    throw new Error(`projects select by id failed: ${error.message}`);
  }

  if (!data) return null;

  return toProjectCard(data as ProjectRow);
}

async function createProjectInSupabase(
  input: {
    title: string;
    summary: string;
    budgetYen?: number;
    deadline?: string;
    category?: string;
    region?: string;
    requiredCommitmentLevel: number;
  },
  owner?: ProjectCreator
): Promise<ProjectCardData> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const id = randomUUID();
    const project = buildProjectFromInput(id, input);
    getMemoryStore().set(id, project);
    return project;
  }

  await withServerTimeout(ensureSeedProjectsPersisted(supabase), SUPABASE_TIMEOUT_MS, "project seed timed out");

  const creator: ProjectCreator = owner ?? {
    id: DEMO_USER_ID,
    name: DEMO_USER_NAME,
    email: DEMO_USER_EMAIL
  };

  await withServerTimeout(
    ensureUsersAndProfiles(supabase, [
      {
        id: creator.id,
        name: creator.name,
        email: creator.email
      }
    ]),
    SUPABASE_TIMEOUT_MS,
    "project owner sync timed out"
  );

  const id = randomUUID();
  const { data, error } = await withServerTimeout(
    supabase
      .from("projects")
      .insert({
        id,
        owner_id: creator.id,
        title: input.title,
        description: input.summary,
        category: input.category?.trim() || "未分類",
        region: normalizePersistedRegion(input.region) ?? "未設定",
        budget_yen: input.budgetYen ?? 0,
        deadline: input.deadline ?? null,
        required_skills: [],
        required_commitment_level: input.requiredCommitmentLevel,
        status: "open"
      })
      .select("id, title, description, category, region, budget_yen, deadline, required_commitment_level, status")
      .single(),
    SUPABASE_TIMEOUT_MS,
    "project insert timed out"
  );

  if (error) {
    throw new Error(`projects insert failed: ${error.message}`);
  }

  return toProjectCard(data as ProjectRow);
}

export async function listProjects(filter?: { region?: string }): Promise<ProjectCardData[]> {
  try {
    return await listProjectsFromSupabase(filter);
  } catch {
    return applyRegionFilter([...getMemoryStore().values()], filter?.region);
  }
}

export async function getProjectById(id: string): Promise<ProjectCardData | null> {
  try {
    return await getProjectByIdFromSupabase(id);
  } catch {
    return getMemoryStore().get(id) ?? null;
  }
}

export async function createProject(
  input: {
    title: string;
    summary: string;
    budgetYen?: number;
    deadline?: string;
    category?: string;
    region?: string;
    requiredCommitmentLevel: number;
  },
  owner?: ProjectCreator
): Promise<ProjectCardData> {
  try {
    return await createProjectInSupabase(input, owner);
  } catch {
    const id = randomUUID();
    const project = buildProjectFromInput(id, input);
    getMemoryStore().set(id, project);
    return project;
  }
}
