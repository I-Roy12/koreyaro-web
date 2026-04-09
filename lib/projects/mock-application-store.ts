import { randomUUID } from "crypto";
import { SEED_PROJECT_IDS } from "@/lib/projects/seed-project-ids";
import { buildSyntheticIdentityFromName, ensureUsersAndProfiles, getDisplayNameMap } from "@/lib/repositories/supabase-identity";
import { maybeGetServerSupabaseClient } from "@/lib/supabase/server";
import { ensureSeedProjectsPersisted } from "@/lib/projects/seed-project-persistence";

type ApplicationStatus = "pending" | "accepted" | "rejected";

type ProjectApplication = {
  id: string;
  projectId: string;
  applicantName: string;
  message: string;
  commitmentLevel: number;
  availableDaysPerWeek?: number;
  availableHoursPerDay?: number;
  availableHoursPerWeek?: number;
  status: ApplicationStatus;
  createdAt: string;
};

type ApplicationStore = {
  applications: ProjectApplication[];
  requiredCommitmentByProject: Record<string, number>;
};

type ApplicationRow = {
  id: string;
  project_id: string;
  applicant_id: string;
  message: string | null;
  commitment_level: number;
  available_days_per_week: number | null;
  available_hours_per_day: number | null;
  available_hours_per_week: number | null;
  status: string;
  created_at: string;
};

const seedRequiredCommitmentByProject: Record<string, number> = {
  [SEED_PROJECT_IDS.p1]: 8,
  [SEED_PROJECT_IDS.p2]: 6,
  [SEED_PROJECT_IDS.p3]: 7,
  [SEED_PROJECT_IDS.p4]: 9
};

const SEED_APPLICATIONS = [
  {
    id: "55555555-5555-4555-8555-555555555551",
    project_id: SEED_PROJECT_IDS.p1,
    applicant_name: "Yuta",
    message: "会場交渉と実行計画づくりを担当できます。",
    commitment_level: 8,
    available_days_per_week: 3,
    available_hours_per_day: 3,
    available_hours_per_week: 10,
    status: "pending" as const
  },
  {
    id: "55555555-5555-4555-8555-555555555552",
    project_id: SEED_PROJECT_IDS.p1,
    applicant_name: "Hana",
    message: "出店者連絡とフォーム改善を進められます。",
    commitment_level: 6,
    available_days_per_week: 2,
    available_hours_per_day: 3,
    available_hours_per_week: 7,
    status: "pending" as const
  }
];

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroApplicationStore: ApplicationStore | undefined;
  // eslint-disable-next-line no-var
  var __koreyaroApplicationSeedPromise: Promise<void> | undefined;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getStore(): ApplicationStore {
  if (!globalThis.__koreyaroApplicationStore) {
    globalThis.__koreyaroApplicationStore = {
      requiredCommitmentByProject: { ...seedRequiredCommitmentByProject },
      applications: [
        {
          id: randomUUID(),
          projectId: SEED_PROJECT_IDS.p1,
          applicantName: "Yuta",
          message: "会場交渉と実行計画づくりを担当できます。",
          commitmentLevel: 8,
          availableDaysPerWeek: 3,
          availableHoursPerDay: 3,
          availableHoursPerWeek: 10,
          status: "pending",
          createdAt: nowIso()
        },
        {
          id: randomUUID(),
          projectId: SEED_PROJECT_IDS.p1,
          applicantName: "Hana",
          message: "出店者連絡とフォーム改善を進められます。",
          commitmentLevel: 6,
          availableDaysPerWeek: 2,
          availableHoursPerDay: 3,
          availableHoursPerWeek: 7,
          status: "pending",
          createdAt: nowIso()
        }
      ]
    };
  }

  return globalThis.__koreyaroApplicationStore;
}

function mapStatus(status: string): ApplicationStatus {
  if (status === "pending" || status === "accepted" || status === "rejected") {
    return status;
  }
  return "pending";
}

function mapApplicationRow(row: ApplicationRow, nameMap: Map<string, string>): ProjectApplication {
  return {
    id: row.id,
    projectId: row.project_id,
    applicantName: nameMap.get(row.applicant_id) ?? "You",
    message: row.message ?? "",
    commitmentLevel: row.commitment_level,
    availableDaysPerWeek: row.available_days_per_week ?? undefined,
    availableHoursPerDay: row.available_hours_per_day ?? undefined,
    availableHoursPerWeek: row.available_hours_per_week ?? undefined,
    status: mapStatus(row.status),
    createdAt: row.created_at
  };
}

async function ensureSeedApplicationsPersisted(): Promise<void> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) return;

  if (!globalThis.__koreyaroApplicationSeedPromise) {
    globalThis.__koreyaroApplicationSeedPromise = (async () => {
      await ensureSeedProjectsPersisted(supabase);

      const identities = SEED_APPLICATIONS.map((seed) => buildSyntheticIdentityFromName(seed.applicant_name));
      await ensureUsersAndProfiles(supabase, identities);

      const now = new Date().toISOString();
      const rows = SEED_APPLICATIONS.map((seed) => {
        const identity = buildSyntheticIdentityFromName(seed.applicant_name);
        return {
          id: seed.id,
          project_id: seed.project_id,
          applicant_id: identity.id,
          message: seed.message,
          commitment_level: seed.commitment_level,
          available_days_per_week: seed.available_days_per_week,
          available_hours_per_day: seed.available_hours_per_day,
          available_hours_per_week: seed.available_hours_per_week,
          status: seed.status,
          created_at: now
        };
      });

      const { error } = await supabase.from("applications").upsert(rows, { onConflict: "id" });

      if (error) {
        throw new Error(`seed applications upsert failed: ${error.message}`);
      }
    })().catch((error) => {
      globalThis.__koreyaroApplicationSeedPromise = undefined;
      throw error;
    });
  }

  await globalThis.__koreyaroApplicationSeedPromise;
}

export async function getRequiredCommitmentLevel(projectId: string): Promise<number> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    return store.requiredCommitmentByProject[projectId] ?? 5;
  }

  try {
    await ensureSeedProjectsPersisted(supabase);

    const { data, error } = await supabase
      .from("projects")
      .select("required_commitment_level")
      .eq("id", projectId)
      .maybeSingle();

    if (error) {
      throw new Error(`required commitment select failed: ${error.message}`);
    }

    if (!data) {
      return seedRequiredCommitmentByProject[projectId] ?? 5;
    }

    return (data as { required_commitment_level: number }).required_commitment_level;
  } catch {
    const store = getStore();
    return store.requiredCommitmentByProject[projectId] ?? 5;
  }
}

export async function listApplications(projectId: string): Promise<ProjectApplication[]> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    return store.applications.filter((application) => application.projectId === projectId);
  }

  try {
    await ensureSeedApplicationsPersisted();

    const { data, error } = await supabase
      .from("applications")
      .select(
        "id, project_id, applicant_id, message, commitment_level, available_days_per_week, available_hours_per_day, available_hours_per_week, status, created_at"
      )
      .eq("project_id", projectId)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(`applications select failed: ${error.message}`);
    }

    const rows = (data ?? []) as ApplicationRow[];
    const applicantIds = rows.map((row) => row.applicant_id);
    const nameMap = await getDisplayNameMap(supabase, applicantIds);

    return rows.map((row) => mapApplicationRow(row, nameMap));
  } catch {
    const store = getStore();
    return store.applications.filter((application) => application.projectId === projectId);
  }
}

export async function createApplication(input: {
  projectId: string;
  applicantName?: string;
  applicantId?: string;
  applicantEmail?: string;
  message: string;
  commitmentLevel: number;
  availableDaysPerWeek?: number;
  availableHoursPerDay?: number;
  availableHoursPerWeek?: number;
}): Promise<ProjectApplication> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();

    const application: ProjectApplication = {
      id: randomUUID(),
      projectId: input.projectId,
      applicantName: input.applicantName ?? "You",
      message: input.message,
      commitmentLevel: input.commitmentLevel,
      availableDaysPerWeek: input.availableDaysPerWeek,
      availableHoursPerDay: input.availableHoursPerDay,
      availableHoursPerWeek: input.availableHoursPerWeek,
      status: "pending",
      createdAt: nowIso()
    };

    store.applications.push(application);
    return application;
  }

  try {
    await ensureSeedProjectsPersisted(supabase);

    const identity =
      input.applicantId && input.applicantEmail && input.applicantName
        ? {
            id: input.applicantId,
            name: input.applicantName,
            email: input.applicantEmail
          }
        : buildSyntheticIdentityFromName(input.applicantName ?? "You");

    await ensureUsersAndProfiles(supabase, [identity]);

    const payload = {
      id: randomUUID(),
      project_id: input.projectId,
      applicant_id: identity.id,
      message: input.message,
      commitment_level: input.commitmentLevel,
      available_days_per_week: input.availableDaysPerWeek ?? null,
      available_hours_per_day: input.availableHoursPerDay ?? null,
      available_hours_per_week: input.availableHoursPerWeek ?? null,
      status: "pending"
    };

    const { data, error } = await supabase
      .from("applications")
      .insert(payload)
      .select(
        "id, project_id, applicant_id, message, commitment_level, available_days_per_week, available_hours_per_day, available_hours_per_week, status, created_at"
      )
      .single();

    if (error && error.code === "23505") {
      const { data: updated, error: updateError } = await supabase
        .from("applications")
        .update({
          message: input.message,
          commitment_level: input.commitmentLevel,
          available_days_per_week: input.availableDaysPerWeek ?? null,
          available_hours_per_day: input.availableHoursPerDay ?? null,
          available_hours_per_week: input.availableHoursPerWeek ?? null,
          status: "pending"
        })
        .eq("project_id", input.projectId)
        .eq("applicant_id", identity.id)
        .select(
          "id, project_id, applicant_id, message, commitment_level, available_days_per_week, available_hours_per_day, available_hours_per_week, status, created_at"
        )
        .single();

      if (updateError) {
        throw new Error(`applications update on conflict failed: ${updateError.message}`);
      }

      const names = new Map<string, string>([[identity.id, identity.name]]);
      return mapApplicationRow(updated as ApplicationRow, names);
    }

    if (error) {
      throw new Error(`applications insert failed: ${error.message}`);
    }

    const names = new Map<string, string>([[identity.id, identity.name]]);
    return mapApplicationRow(data as ApplicationRow, names);
  } catch {
    const store = getStore();

    const application: ProjectApplication = {
      id: randomUUID(),
      projectId: input.projectId,
      applicantName: input.applicantName ?? "You",
      message: input.message,
      commitmentLevel: input.commitmentLevel,
      availableDaysPerWeek: input.availableDaysPerWeek,
      availableHoursPerDay: input.availableHoursPerDay,
      availableHoursPerWeek: input.availableHoursPerWeek,
      status: "pending",
      createdAt: nowIso()
    };

    store.applications.push(application);
    return application;
  }
}

export async function updateApplicationStatus(
  id: string,
  status: Exclude<ApplicationStatus, "pending">
): Promise<ProjectApplication | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const index = store.applications.findIndex((application) => application.id === id);
    if (index === -1) return null;

    const current = store.applications[index];
    const updated: ProjectApplication = {
      ...current,
      status
    };

    store.applications[index] = updated;
    return updated;
  }

  try {
    const { data, error } = await supabase
      .from("applications")
      .update({ status })
      .eq("id", id)
      .select(
        "id, project_id, applicant_id, message, commitment_level, available_days_per_week, available_hours_per_day, available_hours_per_week, status, created_at"
      )
      .maybeSingle();

    if (error) {
      throw new Error(`applications status update failed: ${error.message}`);
    }

    if (!data) return null;

    const row = data as ApplicationRow;
    const names = await getDisplayNameMap(supabase, [row.applicant_id]);
    return mapApplicationRow(row, names);
  } catch {
    const store = getStore();
    const index = store.applications.findIndex((application) => application.id === id);
    if (index === -1) return null;

    const current = store.applications[index];
    const updated: ProjectApplication = {
      ...current,
      status
    };

    store.applications[index] = updated;
    return updated;
  }
}
