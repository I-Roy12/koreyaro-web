import { randomUUID } from "crypto";
import { SupabaseClient } from "@supabase/supabase-js";
import { SEED_PROJECT_IDS } from "@/lib/projects/seed-project-ids";
import {
  buildSyntheticIdentityFromName,
  ensureUsersAndProfiles,
  getDisplayNameMap
} from "@/lib/repositories/supabase-identity";
import type { PersistedUserIdentity } from "@/lib/repositories/supabase-identity";
import { maybeGetServerSupabaseClient } from "@/lib/supabase/server";
import type {
  ProjectRoom,
  ProjectRoomAvailabilitySlot,
  ProjectRoomMessage,
  ProjectRoomTask,
  ProjectRoomTaskStatus
} from "@/lib/projects/types";
import { ensureSeedProjectsPersisted } from "@/lib/projects/seed-project-persistence";

type RoomStore = Map<string, ProjectRoom>;
type OwnershipStore = Map<string, string>;

type TaskRow = {
  id: string;
  project_id: string;
  assignee_id: string | null;
  title: string;
  description: string | null;
  status: string;
  due_date: string | null;
  created_at: string;
};

type MessageRow = {
  id: string;
  project_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

type ProjectRow = {
  id: string;
  title: string;
  created_at: string;
};

type AvailabilityRow = {
  id: string;
  project_id: string;
  user_id: string;
  day_of_week: number;
  start_hour: number;
  end_hour: number;
  created_at: string;
  updated_at: string;
};

export type CreateProjectAvailabilitySlotResult = {
  slot: ProjectRoomAvailabilitySlot;
  persistence: "server" | "local_fallback" | "local_only";
};

export type CreateProjectRoomMessageResult = {
  message: ProjectRoomMessage;
  persistence: "server" | "local_fallback" | "local_only";
};

export type CreateProjectRoomTaskResult = {
  task: ProjectRoomTask;
  persistence: "server" | "local_fallback" | "local_only";
};

const SEED_ROOM_TASKS = [
  {
    id: "66666666-6666-4666-8666-666666666611",
    project_id: SEED_PROJECT_IDS.p1,
    title: "会場候補を3つに絞る",
    assignee_name: "Akira",
    status: "doing" as const,
    due_date: "2026-03-05"
  },
  {
    id: "66666666-6666-4666-8666-666666666612",
    project_id: SEED_PROJECT_IDS.p1,
    title: "出店者募集フォーム作成",
    assignee_name: "Mina",
    status: "todo" as const,
    due_date: "2026-03-06"
  },
  {
    id: "66666666-6666-4666-8666-666666666613",
    project_id: SEED_PROJECT_IDS.p1,
    title: "当日導線のラフ作成",
    assignee_name: "Kento",
    status: "done" as const,
    due_date: "2026-03-03"
  },
  {
    id: "66666666-6666-4666-8666-666666666621",
    project_id: SEED_PROJECT_IDS.p2,
    title: "ヒーロー見出し案を3つ出す",
    assignee_name: "Riku",
    status: "todo" as const,
    due_date: null
  }
];

const SEED_ROOM_MESSAGES = [
  {
    id: "77777777-7777-4777-8777-777777777711",
    project_id: SEED_PROJECT_IDS.p1,
    sender_name: "Akira",
    body: "本日18時までに会場候補の費用比較を出します。"
  },
  {
    id: "77777777-7777-4777-8777-777777777712",
    project_id: SEED_PROJECT_IDS.p1,
    sender_name: "Mina",
    body: "出店者向けフォームの初稿を共有しました。"
  },
  {
    id: "77777777-7777-4777-8777-777777777721",
    project_id: SEED_PROJECT_IDS.p2,
    sender_name: "Riku",
    body: "CTA文言の候補をまとめます。"
  }
];

const SEED_AVAILABILITY_SLOTS = [
  {
    id: "88888888-8888-4888-8888-888888888811",
    project_id: SEED_PROJECT_IDS.p1,
    user_name: "Akira",
    day_of_week: 3,
    start_hour: 20,
    end_hour: 22
  },
  {
    id: "88888888-8888-4888-8888-888888888812",
    project_id: SEED_PROJECT_IDS.p1,
    user_name: "Mina",
    day_of_week: 3,
    start_hour: 19,
    end_hour: 22
  },
  {
    id: "88888888-8888-4888-8888-888888888813",
    project_id: SEED_PROJECT_IDS.p1,
    user_name: "Kento",
    day_of_week: 6,
    start_hour: 10,
    end_hour: 13
  }
];

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroRoomStore: RoomStore | undefined;
  // eslint-disable-next-line no-var
  var __koreyaroRoomSeedPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __koreyaroTaskOwnerStore: OwnershipStore | undefined;
  // eslint-disable-next-line no-var
  var __koreyaroMessageOwnerStore: OwnershipStore | undefined;
  // eslint-disable-next-line no-var
  var __koreyaroAvailabilityOwnerStore: OwnershipStore | undefined;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getTaskOwnerStore(): OwnershipStore {
  if (!globalThis.__koreyaroTaskOwnerStore) {
    globalThis.__koreyaroTaskOwnerStore = new Map<string, string>();
  }
  return globalThis.__koreyaroTaskOwnerStore;
}

function getMessageOwnerStore(): OwnershipStore {
  if (!globalThis.__koreyaroMessageOwnerStore) {
    globalThis.__koreyaroMessageOwnerStore = new Map<string, string>();
  }
  return globalThis.__koreyaroMessageOwnerStore;
}

function getAvailabilityOwnerStore(): OwnershipStore {
  if (!globalThis.__koreyaroAvailabilityOwnerStore) {
    globalThis.__koreyaroAvailabilityOwnerStore = new Map<string, string>();
  }
  return globalThis.__koreyaroAvailabilityOwnerStore;
}

function makeTask(input: {
  projectId: string;
  title: string;
  description?: string;
  assigneeName?: string;
  status?: ProjectRoomTaskStatus;
  dueDate?: string;
}): ProjectRoomTask {
  const stamp = nowIso();
  return {
    id: randomUUID(),
    projectId: input.projectId,
    title: input.title,
    description: input.description,
    assigneeName: input.assigneeName,
    status: input.status ?? "todo",
    dueDate: input.dueDate,
    createdAt: stamp,
    updatedAt: stamp
  };
}

function makeMessage(input: { projectId: string; senderName: string; body: string }): ProjectRoomMessage {
  return {
    id: randomUUID(),
    projectId: input.projectId,
    senderName: input.senderName,
    body: input.body,
    createdAt: nowIso()
  };
}

function makeAvailabilitySlot(input: {
  projectId: string;
  userId: string;
  userName: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startHour: number;
  endHour: number;
}): ProjectRoomAvailabilitySlot {
  const stamp = nowIso();
  return {
    id: randomUUID(),
    projectId: input.projectId,
    userId: input.userId,
    userName: input.userName,
    dayOfWeek: input.dayOfWeek,
    startHour: input.startHour,
    endHour: input.endHour,
    createdAt: stamp,
    updatedAt: stamp
  };
}

function mapStatus(status: string): ProjectRoomTaskStatus {
  if (status === "todo" || status === "doing" || status === "done") {
    return status;
  }
  return "todo";
}

function seedRooms(store: RoomStore) {
  const p1 = SEED_PROJECT_IDS.p1;
  const p2 = SEED_PROJECT_IDS.p2;
  const taskOwnerStore = getTaskOwnerStore();
  const messageOwnerStore = getMessageOwnerStore();
  const availabilityOwnerStore = getAvailabilityOwnerStore();

  const p1Tasks = [
    makeTask({ projectId: p1, title: "会場候補を3つに絞る", assigneeName: "Akira", status: "doing", dueDate: "2026-03-05" }),
    makeTask({ projectId: p1, title: "出店者募集フォーム作成", assigneeName: "Mina", status: "todo", dueDate: "2026-03-06" }),
    makeTask({ projectId: p1, title: "当日導線のラフ作成", assigneeName: "Kento", status: "done", dueDate: "2026-03-03" })
  ];
  const p1Messages = [
    makeMessage({ projectId: p1, senderName: "Akira", body: "本日18時までに会場候補の費用比較を出します。" }),
    makeMessage({ projectId: p1, senderName: "Mina", body: "出店者向けフォームの初稿を共有しました。" })
  ];
  const p1Availability = SEED_AVAILABILITY_SLOTS.filter((slot) => slot.project_id === p1).map((slot) => {
    const identity = buildSyntheticIdentityFromName(slot.user_name);
    const availability = makeAvailabilitySlot({
      projectId: p1,
      userId: identity.id,
      userName: slot.user_name,
      dayOfWeek: slot.day_of_week as 1 | 2 | 3 | 4 | 5 | 6 | 7,
      startHour: slot.start_hour,
      endHour: slot.end_hour
    });
    availabilityOwnerStore.set(availability.id, identity.id);
    return availability;
  });

  store.set(p1, {
    projectId: p1,
    title: "地域マルシェを2週間で立ち上げる",
    tasks: p1Tasks,
    messages: p1Messages,
    availabilitySlots: p1Availability,
    updatedAt: nowIso()
  });

  const p2Tasks = [makeTask({ projectId: p2, title: "ヒーロー見出し案を3つ出す", assigneeName: "Riku", status: "todo" })];
  const p2Messages = [makeMessage({ projectId: p2, senderName: "Riku", body: "CTA文言の候補をまとめます。" })];

  store.set(p2, {
    projectId: p2,
    title: "プロダクトLPの改善とCVR検証",
    tasks: p2Tasks,
    messages: p2Messages,
    availabilitySlots: [],
    updatedAt: nowIso()
  });

  for (const task of [...p1Tasks, ...p2Tasks]) {
    if (!task.assigneeName) continue;
    taskOwnerStore.set(task.id, buildSyntheticIdentityFromName(task.assigneeName).id);
  }

  for (const message of [...p1Messages, ...p2Messages]) {
    messageOwnerStore.set(message.id, buildSyntheticIdentityFromName(message.senderName).id);
  }
}

function getStore(): RoomStore {
  if (!globalThis.__koreyaroRoomStore) {
    globalThis.__koreyaroRoomStore = new Map<string, ProjectRoom>();
    getTaskOwnerStore().clear();
    getMessageOwnerStore().clear();
    getAvailabilityOwnerStore().clear();
    seedRooms(globalThis.__koreyaroRoomStore);
  }

  return globalThis.__koreyaroRoomStore;
}

function buildRoomUpdatedAt(
  projectCreatedAt: string,
  tasks: ProjectRoomTask[],
  messages: ProjectRoomMessage[],
  availabilitySlots: ProjectRoomAvailabilitySlot[]
): string {
  const candidates = [
    projectCreatedAt,
    ...tasks.map((task) => task.updatedAt),
    ...messages.map((message) => message.createdAt),
    ...availabilitySlots.map((slot) => slot.updatedAt)
  ].map((value) => Date.parse(value));
  const latest = Math.max(...candidates.filter((value) => Number.isFinite(value)));
  if (!Number.isFinite(latest)) return nowIso();
  return new Date(latest).toISOString();
}

async function ensureSeedRoomsPersisted(supabase: SupabaseClient): Promise<void> {
  if (!globalThis.__koreyaroRoomSeedPromise) {
    globalThis.__koreyaroRoomSeedPromise = (async () => {
      await ensureSeedProjectsPersisted(supabase);

      const identities: PersistedUserIdentity[] = [
        ...new Set(
          SEED_ROOM_TASKS.map((item) => item.assignee_name)
            .concat(SEED_ROOM_MESSAGES.map((item) => item.sender_name))
            .concat(SEED_AVAILABILITY_SLOTS.map((item) => item.user_name))
        )
      ].map((name) => buildSyntheticIdentityFromName(name));

      await ensureUsersAndProfiles(supabase, identities);

      const { error: taskError } = await supabase.from("tasks").upsert(
        SEED_ROOM_TASKS.map((task) => ({
          id: task.id,
          project_id: task.project_id,
          assignee_id: buildSyntheticIdentityFromName(task.assignee_name).id,
          title: task.title,
          description: null,
          status: task.status,
          due_date: task.due_date
        })),
        { onConflict: "id" }
      );

      if (taskError) {
        throw new Error(`seed tasks upsert failed: ${taskError.message}`);
      }

      const { error: messageError } = await supabase.from("messages").upsert(
        SEED_ROOM_MESSAGES.map((message) => ({
          id: message.id,
          project_id: message.project_id,
          sender_id: buildSyntheticIdentityFromName(message.sender_name).id,
          body: message.body
        })),
        { onConflict: "id" }
      );

      if (messageError) {
        throw new Error(`seed messages upsert failed: ${messageError.message}`);
      }

      const { error: availabilityError } = await supabase.from("project_availability_slots").upsert(
        SEED_AVAILABILITY_SLOTS.map((slot) => ({
          id: slot.id,
          project_id: slot.project_id,
          user_id: buildSyntheticIdentityFromName(slot.user_name).id,
          day_of_week: slot.day_of_week,
          start_hour: slot.start_hour,
          end_hour: slot.end_hour
        })),
        { onConflict: "id" }
      );

      if (availabilityError) {
        throw new Error(`seed availability upsert failed: ${availabilityError.message}`);
      }
    })().catch((error) => {
      globalThis.__koreyaroRoomSeedPromise = undefined;
      throw error;
    });
  }

  await globalThis.__koreyaroRoomSeedPromise;
}

async function getProjectRow(supabase: SupabaseClient, projectId: string): Promise<ProjectRow | null> {
  const { data, error } = await supabase
    .from("projects")
    .select("id, title, created_at")
    .eq("id", projectId)
    .maybeSingle();

  if (error) {
    throw new Error(`project room project select failed: ${error.message}`);
  }

  if (!data) return null;
  return data as ProjectRow;
}

export async function getProjectRoom(projectId: string): Promise<ProjectRoom | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    return store.get(projectId) ?? null;
  }

  try {
    await ensureSeedRoomsPersisted(supabase);

    const project = await getProjectRow(supabase, projectId);
    if (!project) return null;

    const [taskResult, messageResult, availabilityResult] = await Promise.all([
      supabase
        .from("tasks")
        .select("id, project_id, assignee_id, title, description, status, due_date, created_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true }),
      supabase
        .from("messages")
        .select("id, project_id, sender_id, body, created_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true }),
      supabase
        .from("project_availability_slots")
        .select("id, project_id, user_id, day_of_week, start_hour, end_hour, created_at, updated_at")
        .eq("project_id", projectId)
        .order("day_of_week", { ascending: true })
        .order("start_hour", { ascending: true })
    ]);

    if (taskResult.error) {
      throw new Error(`room tasks select failed: ${taskResult.error.message}`);
    }

    if (messageResult.error) {
      throw new Error(`room messages select failed: ${messageResult.error.message}`);
    }
    if (availabilityResult.error) {
      throw new Error(`room availability select failed: ${availabilityResult.error.message}`);
    }

    const taskRows = (taskResult.data ?? []) as TaskRow[];
    const messageRows = (messageResult.data ?? []) as MessageRow[];
    const availabilityRows = (availabilityResult.data ?? []) as AvailabilityRow[];

    const userIds = [
      ...new Set(
        taskRows
          .flatMap((row) => [row.assignee_id ?? ""])
          .concat(messageRows.map((row) => row.sender_id))
          .concat(availabilityRows.map((row) => row.user_id))
      )
    ].filter((id) => id.length > 0);
    const nameMap = await getDisplayNameMap(supabase, userIds);

    const tasks: ProjectRoomTask[] = taskRows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      description: row.description ?? undefined,
      assigneeName: row.assignee_id ? nameMap.get(row.assignee_id) : undefined,
      status: mapStatus(row.status),
      dueDate: row.due_date ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.created_at
    }));

    const messages: ProjectRoomMessage[] = messageRows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      senderName: nameMap.get(row.sender_id) ?? "You",
      body: row.body,
      createdAt: row.created_at
    }));
    const availabilitySlots: ProjectRoomAvailabilitySlot[] = availabilityRows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      userId: row.user_id,
      userName: nameMap.get(row.user_id) ?? "You",
      dayOfWeek: row.day_of_week as 1 | 2 | 3 | 4 | 5 | 6 | 7,
      startHour: row.start_hour,
      endHour: row.end_hour,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));

    return {
      projectId,
      title: project.title,
      tasks,
      messages,
      availabilitySlots,
      updatedAt: buildRoomUpdatedAt(project.created_at, tasks, messages, availabilitySlots)
    };
  } catch {
    const store = getStore();
    return store.get(projectId) ?? null;
  }
}

export async function ensureProjectRoom(projectId: string): Promise<ProjectRoom> {
  const supabase = maybeGetServerSupabaseClient();

  const existing = await getProjectRoom(projectId);
  if (existing) return existing;

  if (!supabase) {
    const store = getStore();

    const created: ProjectRoom = {
      projectId,
      title: `Project ${projectId}`,
      tasks: [],
      messages: [],
      availabilitySlots: [],
      updatedAt: nowIso()
    };

    store.set(projectId, created);
    return created;
  }

  try {
    await ensureSeedProjectsPersisted(supabase);

    const project = await getProjectRow(supabase, projectId);
    if (!project) {
      return {
        projectId,
        title: `Project ${projectId}`,
        tasks: [],
        messages: [],
        availabilitySlots: [],
        updatedAt: nowIso()
      };
    }

    return {
      projectId,
      title: project.title,
      tasks: [],
      messages: [],
      availabilitySlots: [],
      updatedAt: project.created_at
    };
  } catch {
    return {
      projectId,
      title: `Project ${projectId}`,
      tasks: [],
      messages: [],
      availabilitySlots: [],
      updatedAt: nowIso()
    };
  }
}

export async function createProjectAvailabilitySlot(input: {
  projectId: string;
  user: PersistedUserIdentity;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startHour: number;
  endHour: number;
}): Promise<CreateProjectAvailabilitySlotResult> {
  const createLocalSlot = async (
    persistence: "local_fallback" | "local_only"
  ): Promise<CreateProjectAvailabilitySlotResult> => {
    const store = getStore();
    const room = await ensureProjectRoom(input.projectId);
    const ownerStore = getAvailabilityOwnerStore();

    const slot = makeAvailabilitySlot({
      projectId: input.projectId,
      userId: input.user.id,
      userName: input.user.name,
      dayOfWeek: input.dayOfWeek,
      startHour: input.startHour,
      endHour: input.endHour
    });

    store.set(input.projectId, {
      ...room,
      availabilitySlots: [...room.availabilitySlots, slot],
      updatedAt: nowIso()
    });
    ownerStore.set(slot.id, input.user.id);
    return { slot, persistence };
  };

  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    return createLocalSlot("local_only");
  }

  try {
    await ensureSeedProjectsPersisted(supabase);
    await ensureUsersAndProfiles(supabase, [input.user]);

    const { data, error } = await supabase
      .from("project_availability_slots")
      .insert({
        id: randomUUID(),
        project_id: input.projectId,
        user_id: input.user.id,
        day_of_week: input.dayOfWeek,
        start_hour: input.startHour,
        end_hour: input.endHour
      })
      .select("id, project_id, user_id, day_of_week, start_hour, end_hour, created_at, updated_at")
      .single();

    if (error) {
      return createLocalSlot("local_fallback");
    }

    const row = data as AvailabilityRow;
    return {
      persistence: "server",
      slot: {
        id: row.id,
        projectId: row.project_id,
        userId: row.user_id,
        userName: input.user.name,
        dayOfWeek: row.day_of_week as 1 | 2 | 3 | 4 | 5 | 6 | 7,
        startHour: row.start_hour,
        endHour: row.end_hour,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }
    };
  } catch {
    return createLocalSlot("local_fallback");
  }
}

export async function deleteProjectAvailabilitySlot(slotId: string): Promise<boolean> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const ownerStore = getAvailabilityOwnerStore();

    for (const [projectId, room] of store.entries()) {
      const nextSlots = room.availabilitySlots.filter((slot) => slot.id !== slotId);
      if (nextSlots.length === room.availabilitySlots.length) continue;

      store.set(projectId, {
        ...room,
        availabilitySlots: nextSlots,
        updatedAt: nowIso()
      });
      ownerStore.delete(slotId);
      return true;
    }

    return false;
  }

  const { data, error } = await supabase
    .from("project_availability_slots")
    .delete()
    .eq("id", slotId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`availability slot delete failed: ${error.message}`);
  }

  return !!data;
}

export async function addProjectRoomMessage(
  projectId: string,
  senderName: string,
  body: string,
  sender?: PersistedUserIdentity
): Promise<CreateProjectRoomMessageResult> {
  const createLocalMessage = (persistence: "local_fallback" | "local_only") => {
    const store = getStore();
    const room = store.get(projectId) ?? {
      projectId,
      title: `Project ${projectId}`,
      tasks: [],
      messages: [],
      availabilitySlots: [],
      updatedAt: nowIso()
    };
    const messageOwnerStore = getMessageOwnerStore();
    const message = makeMessage({ projectId, senderName, body });
    const updated: ProjectRoom = {
      ...room,
      messages: [...room.messages, message],
      updatedAt: nowIso()
    };

    store.set(projectId, updated);
    messageOwnerStore.set(message.id, sender?.id ?? buildSyntheticIdentityFromName(senderName).id);
    return { message, persistence } satisfies CreateProjectRoomMessageResult;
  };

  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    await ensureProjectRoom(projectId);
    return createLocalMessage("local_only");
  }

  await ensureSeedProjectsPersisted(supabase);

  const identity = sender ?? buildSyntheticIdentityFromName(senderName);
  await ensureUsersAndProfiles(supabase, [identity]);

  const { data, error } = await supabase
    .from("messages")
    .insert({
      id: randomUUID(),
      project_id: projectId,
      sender_id: identity.id,
      body
    })
    .select("id, project_id, sender_id, body, created_at")
    .single();

  if (error) {
    return createLocalMessage("local_fallback");
  }

  const row = data as MessageRow;

  return {
    message: {
      id: row.id,
      projectId: row.project_id,
      senderName: identity.name,
      body: row.body,
      createdAt: row.created_at
    },
    persistence: "server"
  };
}

export async function createProjectRoomTask(input: {
  projectId: string;
  title: string;
  description?: string;
  assigneeName?: string;
  dueDate?: string;
  assignee?: PersistedUserIdentity;
}): Promise<CreateProjectRoomTaskResult> {
  const createLocalTask = (persistence: "local_fallback" | "local_only") => {
    const store = getStore();
    const room = store.get(input.projectId) ?? {
      projectId: input.projectId,
      title: `Project ${input.projectId}`,
      tasks: [],
      messages: [],
      availabilitySlots: [],
      updatedAt: nowIso()
    };
    const taskOwnerStore = getTaskOwnerStore();

    const task = makeTask({
      projectId: input.projectId,
      title: input.title,
      description: input.description,
      assigneeName: input.assigneeName,
      dueDate: input.dueDate,
      status: "todo"
    });

    const updated: ProjectRoom = {
      ...room,
      tasks: [...room.tasks, task],
      updatedAt: nowIso()
    };

    store.set(input.projectId, updated);
    taskOwnerStore.set(task.id, input.assignee?.id ?? buildSyntheticIdentityFromName(input.assigneeName ?? "You").id);
    return { task, persistence } satisfies CreateProjectRoomTaskResult;
  };

  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    await ensureProjectRoom(input.projectId);
    return createLocalTask("local_only");
  }

  await ensureSeedProjectsPersisted(supabase);

  const assigneeIdentity =
    input.assignee ?? (input.assigneeName ? buildSyntheticIdentityFromName(input.assigneeName) : undefined);

  if (assigneeIdentity) {
    await ensureUsersAndProfiles(supabase, [assigneeIdentity]);
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      id: randomUUID(),
      project_id: input.projectId,
      assignee_id: assigneeIdentity?.id ?? null,
      title: input.title,
      description: input.description ?? null,
      status: "todo",
      due_date: input.dueDate ?? null
    })
    .select("id, project_id, assignee_id, title, description, status, due_date, created_at")
    .single();

  if (error) {
    return createLocalTask("local_fallback");
  }

  const row = data as TaskRow;

  return {
    task: {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      description: row.description ?? undefined,
      assigneeName: assigneeIdentity?.name,
      status: mapStatus(row.status),
      dueDate: row.due_date ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.created_at
    },
    persistence: "server"
  };
}

export async function updateProjectRoomTask(
  taskId: string,
  patch: {
    status?: ProjectRoomTaskStatus;
    title?: string;
    description?: string | null;
    assigneeName?: string | null;
    dueDate?: string | null;
  }
): Promise<ProjectRoomTask | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();

    for (const [projectId, room] of store.entries()) {
      const idx = room.tasks.findIndex((task) => task.id === taskId);
      if (idx === -1) continue;

      const current = room.tasks[idx];
      const updatedTask: ProjectRoomTask = {
        ...current,
        title: patch.title ?? current.title,
        description:
          patch.description === undefined ? current.description : patch.description ?? undefined,
        assigneeName:
          patch.assigneeName === undefined ? current.assigneeName : patch.assigneeName ?? undefined,
        status: patch.status ?? current.status,
        dueDate: patch.dueDate === undefined ? current.dueDate : patch.dueDate ?? undefined,
        updatedAt: nowIso()
      };

      const nextTasks = [...room.tasks];
      nextTasks[idx] = updatedTask;

      const nextRoom: ProjectRoom = {
        ...room,
        tasks: nextTasks,
        updatedAt: nowIso()
      };

      store.set(projectId, nextRoom);
      return updatedTask;
    }

    return null;
  }

  const assigneeIdentity =
    patch.assigneeName === undefined
      ? undefined
      : patch.assigneeName
        ? buildSyntheticIdentityFromName(patch.assigneeName)
        : null;

  if (assigneeIdentity) {
    await ensureUsersAndProfiles(supabase, [assigneeIdentity]);
  }

  const updatePayload: {
    status?: ProjectRoomTaskStatus;
    title?: string;
    description?: string | null;
    assignee_id?: string | null;
    due_date?: string | null;
  } = {};

  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.title !== undefined) updatePayload.title = patch.title;
  if (patch.description !== undefined) updatePayload.description = patch.description ?? null;
  if (patch.assigneeName !== undefined) updatePayload.assignee_id = assigneeIdentity?.id ?? null;
  if (patch.dueDate !== undefined) updatePayload.due_date = patch.dueDate ?? null;

  const { data, error } = await supabase
    .from("tasks")
    .update(updatePayload)
    .eq("id", taskId)
    .select("id, project_id, assignee_id, title, description, status, due_date, created_at")
    .maybeSingle();

  if (error) {
    throw new Error(`room task update failed: ${error.message}`);
  }

  if (!data) return null;

  const row = data as TaskRow;
  const nameMap = await getDisplayNameMap(supabase, row.assignee_id ? [row.assignee_id] : []);

  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description ?? undefined,
    assigneeName:
      row.assignee_id ? (nameMap.get(row.assignee_id) ?? assigneeIdentity?.name) : undefined,
    status: mapStatus(row.status),
    dueDate: row.due_date ?? undefined,
    createdAt: row.created_at,
    updatedAt: nowIso()
  };
}

export async function deleteProjectRoomTask(taskId: string): Promise<boolean> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const taskOwnerStore = getTaskOwnerStore();

    for (const [projectId, room] of store.entries()) {
      const nextTasks = room.tasks.filter((task) => task.id !== taskId);
      if (nextTasks.length === room.tasks.length) continue;

      store.set(projectId, {
        ...room,
        tasks: nextTasks,
        updatedAt: nowIso()
      });
      taskOwnerStore.delete(taskId);

      return true;
    }

    return false;
  }

  const { data, error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", taskId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`room task delete failed: ${error.message}`);
  }

  return !!data;
}

export async function updateProjectRoomMessage(messageId: string, body: string): Promise<ProjectRoomMessage | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();

    for (const [projectId, room] of store.entries()) {
      const idx = room.messages.findIndex((message) => message.id === messageId);
      if (idx === -1) continue;

      const current = room.messages[idx];
      const updatedMessage: ProjectRoomMessage = {
        ...current,
        body
      };

      const nextMessages = [...room.messages];
      nextMessages[idx] = updatedMessage;

      store.set(projectId, {
        ...room,
        messages: nextMessages,
        updatedAt: nowIso()
      });

      return updatedMessage;
    }

    return null;
  }

  const { data, error } = await supabase
    .from("messages")
    .update({ body })
    .eq("id", messageId)
    .select("id, project_id, sender_id, body, created_at")
    .maybeSingle();

  if (error) {
    throw new Error(`room message update failed: ${error.message}`);
  }

  if (!data) return null;

  const row = data as MessageRow;
  const nameMap = await getDisplayNameMap(supabase, [row.sender_id]);

  return {
    id: row.id,
    projectId: row.project_id,
    senderName: nameMap.get(row.sender_id) ?? "You",
    body: row.body,
    createdAt: row.created_at
  };
}

export async function deleteProjectRoomMessage(messageId: string): Promise<boolean> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const messageOwnerStore = getMessageOwnerStore();

    for (const [projectId, room] of store.entries()) {
      const nextMessages = room.messages.filter((message) => message.id !== messageId);
      if (nextMessages.length === room.messages.length) continue;

      store.set(projectId, {
        ...room,
        messages: nextMessages,
        updatedAt: nowIso()
      });
      messageOwnerStore.delete(messageId);

      return true;
    }

    return false;
  }

  const { data, error } = await supabase
    .from("messages")
    .delete()
    .eq("id", messageId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`room message delete failed: ${error.message}`);
  }

  return !!data;
}

type OwnershipLookup =
  | { found: false }
  | { found: true; ownerUserId: string | null };

export async function getProjectRoomTaskOwnership(taskId: string): Promise<OwnershipLookup> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const ownerStore = getTaskOwnerStore();

    for (const room of store.values()) {
      if (room.tasks.some((task) => task.id === taskId)) {
        return { found: true, ownerUserId: ownerStore.get(taskId) ?? null };
      }
    }

    return { found: false };
  }

  const { data, error } = await supabase
    .from("tasks")
    .select("id, assignee_id")
    .eq("id", taskId)
    .maybeSingle();

  if (error) {
    throw new Error(`room task ownership select failed: ${error.message}`);
  }

  if (!data) return { found: false };

  return { found: true, ownerUserId: (data as { assignee_id: string | null }).assignee_id ?? null };
}

export async function getProjectRoomMessageOwnership(messageId: string): Promise<OwnershipLookup> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const ownerStore = getMessageOwnerStore();

    for (const room of store.values()) {
      if (room.messages.some((message) => message.id === messageId)) {
        return { found: true, ownerUserId: ownerStore.get(messageId) ?? null };
      }
    }

    return { found: false };
  }

  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id")
    .eq("id", messageId)
    .maybeSingle();

  if (error) {
    throw new Error(`room message ownership select failed: ${error.message}`);
  }

  if (!data) return { found: false };

  return { found: true, ownerUserId: (data as { sender_id: string | null }).sender_id ?? null };
}

export async function getProjectAvailabilitySlotOwnership(slotId: string): Promise<OwnershipLookup> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const ownerStore = getAvailabilityOwnerStore();

    for (const room of store.values()) {
      if (room.availabilitySlots.some((slot) => slot.id === slotId)) {
        return { found: true, ownerUserId: ownerStore.get(slotId) ?? null };
      }
    }

    return { found: false };
  }

  const { data, error } = await supabase
    .from("project_availability_slots")
    .select("id, user_id")
    .eq("id", slotId)
    .maybeSingle();

  if (error) {
    throw new Error(`availability slot ownership select failed: ${error.message}`);
  }

  if (!data) return { found: false };

  return { found: true, ownerUserId: (data as { user_id: string | null }).user_id ?? null };
}
