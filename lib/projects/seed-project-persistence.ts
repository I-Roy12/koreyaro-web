import { SupabaseClient } from "@supabase/supabase-js";
import { seedProjects } from "@/lib/mock-data";
import { DEMO_USER_EMAIL, DEMO_USER_ID, DEMO_USER_NAME } from "@/lib/auth/store";
import { ensureUsersAndProfiles } from "@/lib/repositories/supabase-identity";

type ProjectRow = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  category: string;
  region: string;
  budget_yen: number;
  deadline: string | null;
  required_skills: string[];
  required_commitment_level: number;
  status: "open" | "in_progress" | "completed";
};

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroSeedProjectsPromise: Promise<void> | undefined;
}

function toProjectRows(): ProjectRow[] {
  return seedProjects.map((project) => ({
    id: project.id,
    owner_id: DEMO_USER_ID,
    title: project.title,
    description: project.summary,
    category: project.category,
    region: project.region,
    budget_yen: project.budgetYen,
    deadline: project.deadline === "未設定" ? null : project.deadline,
    required_skills: [],
    required_commitment_level: project.requiredCommitmentLevel,
    status: project.status === "completed" ? "completed" : project.status
  }));
}

async function persistSeedProjectsInternal(supabase: SupabaseClient): Promise<void> {
  await ensureUsersAndProfiles(supabase, [
    {
      id: DEMO_USER_ID,
      email: DEMO_USER_EMAIL,
      name: DEMO_USER_NAME
    }
  ]);

  const { error } = await supabase.from("projects").upsert(toProjectRows(), { onConflict: "id" });

  if (error) {
    throw new Error(`seed projects upsert failed: ${error.message}`);
  }
}

export async function ensureSeedProjectsPersisted(supabase: SupabaseClient): Promise<void> {
  if (!globalThis.__koreyaroSeedProjectsPromise) {
    globalThis.__koreyaroSeedProjectsPromise = persistSeedProjectsInternal(supabase).catch((error) => {
      globalThis.__koreyaroSeedProjectsPromise = undefined;
      throw error;
    });
  }

  await globalThis.__koreyaroSeedProjectsPromise;
}
