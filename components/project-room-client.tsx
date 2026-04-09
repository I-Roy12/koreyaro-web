"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { FeedbackToast, FeedbackToastTone } from "@/components/feedback-toast";
import { MobileBackButton } from "@/components/mobile-back-button";
import { fetchJsonWithTimeout } from "@/lib/client/fetch-json";
import { ADVICE_PUBLIC_ENABLED } from "@/lib/features/advice-public";
import {
  ProjectRoom,
  ProjectRoomAvailabilitySlot,
  ProjectRoomMessage,
  ProjectRoomTask,
  ProjectRoomTaskStatus
} from "@/lib/projects/types";

type ProjectRoomClientProps = {
  projectId: string;
  initialRoom: ProjectRoom | null;
  currentUserId: string | null;
};

type ApiErrorResponse = {
  error?: { code?: string; message?: string };
};

type AvailabilityCreateResponse = {
  slot: ProjectRoomAvailabilitySlot;
  persistence: "server" | "local_fallback" | "local_only";
};
type TaskCreateResponse = {
  task: ProjectRoomTask;
  persistence: "server" | "local_fallback" | "local_only";
};
type MessageCreateResponse = {
  message: ProjectRoomMessage;
  persistence: "server" | "local_fallback" | "local_only";
};

type MenuTarget = { kind: "task" | "message"; id: string } | null;
type ConfirmDialog =
  | { kind: "delete-task"; id: string; title: string }
  | { kind: "delete-message"; id: string }
  | null;
type AvailabilityDetailDialog = {
  label: string;
  count: number;
  names: string[];
} | null;
type SaveStateTone = "server" | "temporary" | "login_required";

const statusLabels: Record<ProjectRoomTaskStatus, string> = {
  todo: "未着手",
  doing: "進行中",
  done: "完了"
};

const statusPillClass: Record<ProjectRoomTaskStatus, string> = {
  todo: "bg-ink/10 text-ink",
  doing: "bg-amber text-ink",
  done: "bg-mint text-paper"
};

const dayLabels = ["月", "火", "水", "木", "金", "土", "日"] as const;
const hours = Array.from({ length: 18 }, (_, index) => index + 6);

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function formatDay(dayOfWeek: number): string {
  return dayLabels[dayOfWeek - 1] ?? `${dayOfWeek}`;
}

function getOverlapSummary(room: ProjectRoom) {
  const overlapMap = new Map<string, number>();

  for (const slot of room.availabilitySlots) {
    for (let hour = slot.startHour; hour < slot.endHour; hour += 1) {
      const key = `${slot.dayOfWeek}-${hour}`;
      overlapMap.set(key, (overlapMap.get(key) ?? 0) + 1);
    }
  }

  let bestKey: string | null = null;
  let bestCount = 0;
  for (const [key, count] of overlapMap.entries()) {
    if (count > bestCount) {
      bestKey = key;
      bestCount = count;
    }
  }

  if (!bestKey) return null;

  const [dayOfWeekRaw, hourRaw] = bestKey.split("-");
  const dayOfWeek = Number(dayOfWeekRaw);
  const hour = Number(hourRaw);

  if (!Number.isFinite(dayOfWeek) || !Number.isFinite(hour)) return null;

  return {
    label: `${formatDay(dayOfWeek)} ${formatHour(hour)}-${formatHour(hour + 1)}`,
    count: bestCount
  };
}

function getTopOverlapRanges(room: ProjectRoom, limit = 5) {
  const overlapMap = new Map<string, { dayOfWeek: number; hour: number; count: number; names: string[] }>();

  for (const slot of room.availabilitySlots ?? []) {
    for (let hour = slot.startHour; hour < slot.endHour; hour += 1) {
      const key = `${slot.dayOfWeek}-${hour}`;
      const current = overlapMap.get(key) ?? {
        dayOfWeek: slot.dayOfWeek,
        hour,
        count: 0,
        names: []
      };

      if (!current.names.includes(slot.userName)) {
        current.names.push(slot.userName);
      }
      current.count = current.names.length;
      overlapMap.set(key, current);
    }
  }

  const sorted = [...overlapMap.values()].sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.hour - b.hour || b.count - a.count
  );

  const merged: { dayOfWeek: number; startHour: number; endHour: number; count: number; names: string[] }[] = [];

  for (const item of sorted) {
    const previous = merged.at(-1);
    const namesKey = item.names.join("|");
    const previousNamesKey = previous?.names.join("|");

    if (
      previous &&
      previous.dayOfWeek === item.dayOfWeek &&
      previous.endHour === item.hour &&
      previous.count === item.count &&
      previousNamesKey === namesKey
    ) {
      previous.endHour = item.hour + 1;
      continue;
    }

    merged.push({
      dayOfWeek: item.dayOfWeek,
      startHour: item.hour,
      endHour: item.hour + 1,
      count: item.count,
      names: item.names
    });
  }

  return merged
    .sort((a, b) => b.count - a.count || (b.endHour - b.startHour) - (a.endHour - a.startHour) || a.dayOfWeek - b.dayOfWeek || a.startHour - b.startHour)
    .slice(0, limit)
    .map((item) => ({
      label: `${formatDay(item.dayOfWeek)} ${formatHour(item.startHour)}-${formatHour(item.endHour)}`,
      count: item.count,
      names: item.names.slice(0, 3)
    }));
}

function getRoomMemberNames(room: ProjectRoom, currentUserId: string | null) {
  const names = new Set<string>();

  for (const slot of room.availabilitySlots ?? []) {
    if (slot.userName) names.add(slot.userName);
  }

  for (const message of room.messages ?? []) {
    if (message.senderName) names.add(message.senderName);
  }

  for (const task of room.tasks ?? []) {
    if (task.assigneeName) names.add(task.assigneeName);
  }

  if (currentUserId) {
    const mySlot = (room.availabilitySlots ?? []).find((slot) => slot.userId === currentUserId);
    if (mySlot?.userName) names.add(mySlot.userName);
  }

  return [...names].sort((a, b) => a.localeCompare(b, "ja"));
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("ja-JP", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function normalizeRoom(room: ProjectRoom | null): ProjectRoom | null {
  if (!room) return null;

  return {
    ...room,
    tasks: Array.isArray(room.tasks) ? room.tasks : [],
    messages: Array.isArray(room.messages) ? room.messages : [],
    availabilitySlots: Array.isArray((room as { availabilitySlots?: unknown }).availabilitySlots)
      ? room.availabilitySlots
      : []
  };
}

function createClientId(prefix: string): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `${prefix}-${cryptoApi.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createDemoAvailabilitySlots(projectId: string): ProjectRoomAvailabilitySlot[] {
  const stamp = new Date().toISOString();

  return [
    {
      id: `demo-${projectId}-1`,
      projectId,
      userId: "demo-akira",
      userName: "Akira",
      dayOfWeek: 3,
      startHour: 20,
      endHour: 22,
      createdAt: stamp,
      updatedAt: stamp
    },
    {
      id: `demo-${projectId}-2`,
      projectId,
      userId: "demo-mina",
      userName: "Mina",
      dayOfWeek: 3,
      startHour: 19,
      endHour: 22,
      createdAt: stamp,
      updatedAt: stamp
    },
    {
      id: `demo-${projectId}-3`,
      projectId,
      userId: "demo-kento",
      userName: "Kento",
      dayOfWeek: 6,
      startHour: 10,
      endHour: 13,
      createdAt: stamp,
      updatedAt: stamp
    }
  ];
}

function makeLocalAvailabilitySlot(input: {
  projectId: string;
  userId: string;
  userName: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startHour: number;
  endHour: number;
}): ProjectRoomAvailabilitySlot {
  const stamp = new Date().toISOString();

  return {
    id: createClientId(`demo-${input.projectId}`),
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

function makeLocalTask(input: {
  projectId: string;
  title: string;
  assigneeName?: string;
}): ProjectRoomTask {
  const stamp = new Date().toISOString();
  return {
    id: createClientId(`draft-task-${input.projectId}`),
    projectId: input.projectId,
    title: input.title,
    assigneeName: input.assigneeName,
    status: "todo",
    createdAt: stamp,
    updatedAt: stamp
  };
}

function makeLocalMessage(input: {
  projectId: string;
  senderName: string;
  body: string;
}): ProjectRoomMessage {
  return {
    id: createClientId(`draft-message-${input.projectId}`),
    projectId: input.projectId,
    senderName: input.senderName,
    body: input.body,
    createdAt: new Date().toISOString()
  };
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]) {
  const seen = new Set<string>();
  return [...primary, ...secondary].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function getSaveStatePresentation(tone: SaveStateTone) {
  switch (tone) {
    case "server":
      return {
        label: "本保存",
        className: "bg-mint/15 text-ink",
        description: "再読み込みしても残る状態です。"
      };
    case "temporary":
      return {
        label: "一時状態",
        className: "bg-amber/25 text-ink",
        description: "いまはこの端末上だけに反映されています。"
      };
    case "login_required":
      return {
        label: "ログイン後に保存",
        className: "bg-paper text-ink/80",
        description: "ログインしてから使うと本保存されます。"
      };
  }
}

export function ProjectRoomClient({ projectId, initialRoom, currentUserId }: ProjectRoomClientProps) {
  const router = useRouter();
  const [room, setRoom] = useState<ProjectRoom | null>(() => normalizeRoom(initialRoom));
  const [loading, setLoading] = useState(initialRoom === null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<FeedbackToastTone>("success");
  const [messageBody, setMessageBody] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [workingTaskId, setWorkingTaskId] = useState<string | null>(null);
  const [workingMessageId, setWorkingMessageId] = useState<string | null>(null);
  const [menuTarget, setMenuTarget] = useState<MenuTarget>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialog>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState("");
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageBody, setEditingMessageBody] = useState("");
  const [availabilityDayOfWeek, setAvailabilityDayOfWeek] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7>(1);
  const [availabilityStartHour, setAvailabilityStartHour] = useState(19);
  const [availabilityEndHour, setAvailabilityEndHour] = useState(21);
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [deletingAvailabilityId, setDeletingAvailabilityId] = useState<string | null>(null);
  const [availabilityDetailDialog, setAvailabilityDetailDialog] = useState<AvailabilityDetailDialog>(null);
  const [localAvailabilitySlots, setLocalAvailabilitySlots] = useState<ProjectRoomAvailabilitySlot[]>([]);
  const [localTasks, setLocalTasks] = useState<ProjectRoomTask[]>([]);
  const [localMessages, setLocalMessages] = useState<ProjectRoomMessage[]>([]);

  const loadRoom = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ProjectRoom | { error?: { message?: string } }>(
        `/api/projects/${projectId}/room`,
        { cache: "no-store", timeoutMs: 10_000 }
      );

      if (!response.ok) {
        throw new Error((json as { error?: { message?: string } }).error?.message ?? "ルームの取得に失敗しました");
      }

      setRoom(normalizeRoom(json as ProjectRoom));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    const normalizedInitialRoom = normalizeRoom(initialRoom);
    setRoom(normalizedInitialRoom);
    if (normalizedInitialRoom) {
      setLoading(false);
      return;
    }
    void loadRoom();
  }, [initialRoom, loadRoom]);

  useEffect(() => {
    if (!room) return;

    if (!currentUserId && room.availabilitySlots.length === 0) {
      setLocalAvailabilitySlots((current) => (current.length > 0 ? current : createDemoAvailabilitySlots(room.projectId)));
      return;
    }
  }, [currentUserId, room]);

  const effectiveTasks = useMemo(() => {
    if (!room) return [];
    return mergeById(room.tasks, localTasks);
  }, [localTasks, room]);

  const effectiveMessages = useMemo(() => {
    if (!room) return [];
    return mergeById(room.messages, localMessages);
  }, [localMessages, room]);

  useEffect(() => {
    if (!menuTarget || !room) return;
    if (menuTarget.kind === "task" && !effectiveTasks.some((task) => task.id === menuTarget.id)) {
      setMenuTarget(null);
      return;
    }
    if (menuTarget.kind === "message" && !effectiveMessages.some((message) => message.id === menuTarget.id)) {
      setMenuTarget(null);
    }
  }, [effectiveMessages, effectiveTasks, menuTarget, room]);

  const effectiveAvailabilitySlots = useMemo(() => {
    if (!room) return [];
    return mergeById(room.availabilitySlots, localAvailabilitySlots);
  }, [localAvailabilitySlots, room]);

  const availabilitySaveTone = useMemo<SaveStateTone>(() => {
    if (!currentUserId) return "login_required";
    return localAvailabilitySlots.length > 0 ? "temporary" : "server";
  }, [currentUserId, localAvailabilitySlots.length]);

  const taskSaveTone = useMemo<SaveStateTone>(() => {
    if (!currentUserId) return "login_required";
    return localTasks.length > 0 ? "temporary" : "server";
  }, [currentUserId, localTasks.length]);

  const messageSaveTone = useMemo<SaveStateTone>(() => {
    if (!currentUserId) return "login_required";
    return localMessages.length > 0 ? "temporary" : "server";
  }, [currentUserId, localMessages.length]);

  const roomWithAvailability = useMemo(() => {
    if (!room) return null;
    return {
      ...room,
      tasks: effectiveTasks,
      messages: effectiveMessages,
      availabilitySlots: effectiveAvailabilitySlots
    };
  }, [effectiveAvailabilitySlots, effectiveMessages, effectiveTasks, room]);

  const tasksByStatus = useMemo(() => {
    const base: Record<ProjectRoomTaskStatus, ProjectRoom["tasks"]> = { todo: [], doing: [], done: [] };
    for (const task of roomWithAvailability?.tasks ?? []) {
      base[task.status].push(task);
    }
    return base;
  }, [roomWithAvailability]);

  const availabilitySummary = useMemo(() => {
    if (!roomWithAvailability) return null;

    const uniqueUsers = new Set(roomWithAvailability.availabilitySlots.map((slot) => slot.userId));
    const mySlots = currentUserId
      ? roomWithAvailability.availabilitySlots.filter((slot) => slot.userId === currentUserId)
      : [];
    const bestOverlap = getOverlapSummary(roomWithAvailability);

    return {
      registeredMembers: uniqueUsers.size,
      mySlotCount: mySlots.length,
      bestOverlap
    };
  }, [currentUserId, roomWithAvailability]);

  const topOverlapSlots = useMemo(() => {
    if (!roomWithAvailability) return [];
    return getTopOverlapRanges(roomWithAvailability);
  }, [roomWithAvailability]);

  const roomMemberNames = useMemo(() => {
    if (!roomWithAvailability) return [];
    return getRoomMemberNames(roomWithAvailability, currentUserId);
  }, [currentUserId, roomWithAvailability]);

  const unregisteredMemberNames = useMemo(() => {
    if (!roomWithAvailability) return [];

    const registered = new Set((roomWithAvailability.availabilitySlots ?? []).map((slot) => slot.userName));
    return roomMemberNames.filter((name) => !registered.has(name));
  }, [roomMemberNames, roomWithAvailability]);

  const groupedAvailability = useMemo(() => {
    const grouped = new Map<string, { id: string; userId: string; userName: string; dayOfWeek: number; startHour: number; endHour: number }[]>();
    for (const slot of effectiveAvailabilitySlots) {
      for (let hour = slot.startHour; hour < slot.endHour; hour += 1) {
        const key = `${slot.dayOfWeek}-${hour}`;
        const items = grouped.get(key) ?? [];
        items.push({
          id: slot.id,
          userId: slot.userId,
          userName: slot.userName,
          dayOfWeek: slot.dayOfWeek,
          startHour: slot.startHour,
          endHour: slot.endHour
        });
        grouped.set(key, items);
      }
    }
    return grouped;
  }, [effectiveAvailabilitySlots]);

  const bestOverlapDetail = useMemo(() => {
    let best:
      | {
          label: string;
          names: string[];
        }
      | null = null;

    for (const [key, slots] of groupedAvailability.entries()) {
      const [dayOfWeekRaw, hourRaw] = key.split("-");
      const dayOfWeek = Number(dayOfWeekRaw);
      const hour = Number(hourRaw);
      const names = [...new Set(slots.map((slot) => slot.userName))];

      if (!best || names.length > best.names.length) {
        best = {
          label: `${formatDay(dayOfWeek)} ${formatHour(hour)}-${formatHour(hour + 1)}`,
          names
        };
      }
    }

    return best;
  }, [groupedAvailability]);

  const myAvailabilitySlots = useMemo(() => {
    if (!roomWithAvailability || !currentUserId) return [];
    return [...roomWithAvailability.availabilitySlots]
      .filter((slot) => slot.userId === currentUserId)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startHour - b.startHour);
  }, [currentUserId, roomWithAvailability]);

  function openAvailabilityDetail(label: string, names: string[]) {
    setAvailabilityDetailDialog({
      label,
      count: names.length,
      names
    });
  }

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingMessage) return;

    const body = messageBody.trim();
    if (!body) return;

    setSendingMessage(true);
    setErrorMessage(null);

    try {
      if (!currentUserId && room) {
        const message = makeLocalMessage({ projectId, senderName: "あなた（デモ）", body });
        setLocalMessages((current) => [...current, message]);
        setMessageBody("");
        setStatusTone("warning");
        setStatusMessage("デモとしてメッセージを追加しました。ログインすると本保存できます。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<MessageCreateResponse | ApiErrorResponse>(`/api/projects/${projectId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ senderName: "You", body }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        const errorJson = json as ApiErrorResponse;
        if (response.status === 401 || errorJson.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        if (room) {
          const message = makeLocalMessage({ projectId, senderName: "あなた（一時）", body });
          setLocalMessages((current) => [...current, message]);
          setMessageBody("");
          setStatusTone("warning");
          setStatusMessage("サーバー保存に失敗したため、この端末上に一時追加しました。");
          return;
        }
        throw new Error(errorJson.error?.message ?? "メッセージ送信に失敗しました");
      }

      const result = json as MessageCreateResponse;
      setMessageBody("");
      if (result.persistence === "server") {
        setStatusTone("success");
        setStatusMessage("メッセージを保存しました");
        await loadRoom();
      } else {
        setLocalMessages((current) => [...current, result.message]);
        setStatusTone("warning");
        setStatusMessage(
          result.persistence === "local_only"
            ? "ローカル環境でメッセージを追加しました。"
            : "サーバー保存に失敗したため、この端末上に一時追加しました。"
        );
      }
    } catch (error) {
      if (room) {
        const message = makeLocalMessage({ projectId, senderName: currentUserId ? "あなた（一時）" : "あなた（デモ）", body });
        setLocalMessages((current) => [...current, message]);
        setMessageBody("");
        setStatusTone("warning");
        setStatusMessage(
          error instanceof Error && error.message.includes("タイムアウト")
            ? "通信がタイムアウトしたため、この端末上に一時追加しました。"
            : "通信に失敗したため、この端末上に一時追加しました。"
        );
        return;
      }
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setSendingMessage(false);
    }
  }

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creatingTask) return;

    const title = taskTitle.trim();
    if (!title) return;

    setCreatingTask(true);
    setErrorMessage(null);

    try {
      if (!currentUserId && room) {
        const task = makeLocalTask({
          projectId,
          title,
          assigneeName: taskAssignee.trim() || "あなた（デモ）"
        });
        setLocalTasks((current) => [...current, task]);
        setTaskTitle("");
        setTaskAssignee("");
        setStatusTone("warning");
        setStatusMessage("デモとしてタスクを追加しました。ログインすると本保存できます。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<TaskCreateResponse | ApiErrorResponse>(`/api/projects/${projectId}/tasks`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, assigneeName: taskAssignee.trim() || undefined }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        const errorJson = json as ApiErrorResponse;
        if (response.status === 401 || errorJson.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        if (room) {
          const task = makeLocalTask({
            projectId,
            title,
            assigneeName: taskAssignee.trim() || "あなた（一時）"
          });
          setLocalTasks((current) => [...current, task]);
          setTaskTitle("");
          setTaskAssignee("");
          setStatusTone("warning");
          setStatusMessage("サーバー保存に失敗したため、この端末上に一時追加しました。");
          return;
        }
        throw new Error(errorJson.error?.message ?? "タスク作成に失敗しました");
      }

      const result = json as TaskCreateResponse;
      setTaskTitle("");
      setTaskAssignee("");
      if (result.persistence === "server") {
        setStatusTone("success");
        setStatusMessage("タスクを保存しました");
        await loadRoom();
      } else {
        setLocalTasks((current) => [...current, result.task]);
        setStatusTone("warning");
        setStatusMessage(
          result.persistence === "local_only"
            ? "ローカル環境でタスクを追加しました。"
            : "サーバー保存に失敗したため、この端末上に一時追加しました。"
        );
      }
    } catch (error) {
      if (room) {
        const task = makeLocalTask({
          projectId,
          title,
          assigneeName: taskAssignee.trim() || (currentUserId ? "あなた（一時）" : "あなた（デモ）")
        });
        setLocalTasks((current) => [...current, task]);
        setTaskTitle("");
        setTaskAssignee("");
        setStatusTone("warning");
        setStatusMessage(
          error instanceof Error && error.message.includes("タイムアウト")
            ? "通信がタイムアウトしたため、この端末上に一時追加しました。"
            : "通信に失敗したため、この端末上に一時追加しました。"
        );
        return;
      }
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setCreatingTask(false);
    }
  }

  async function updateTaskStatus(taskId: string, status: ProjectRoomTaskStatus) {
    if (workingTaskId) return;
    setWorkingTaskId(taskId);
    setErrorMessage(null);

    try {
      if (localTasks.some((task) => task.id === taskId)) {
        setLocalTasks((current) =>
          current.map((task) => (task.id === taskId ? { ...task, status, updatedAt: new Date().toISOString() } : task))
        );
        setStatusTone("warning");
        setStatusMessage("一時追加中のタスク状態を更新しました。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "タスク更新に失敗しました");
      }

      setStatusTone("success");
      setStatusMessage("タスクの状態を更新しました");
      await loadRoom();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setWorkingTaskId(null);
    }
  }

  function startTaskEdit(taskId: string, currentTitle: string) {
    setEditingTaskId(taskId);
    setEditingTaskTitle(currentTitle);
    setMenuTarget(null);
  }

  async function saveTaskEdit(taskId: string) {
    if (workingTaskId) return;
    const title = editingTaskTitle.trim();
    if (!title) {
      setErrorMessage("タスク名を入力してください");
      return;
    }

    setWorkingTaskId(taskId);
    setErrorMessage(null);

    try {
      if (localTasks.some((task) => task.id === taskId)) {
        setLocalTasks((current) =>
          current.map((task) =>
            task.id === taskId ? { ...task, title, updatedAt: new Date().toISOString() } : task
          )
        );
        setEditingTaskId(null);
        setEditingTaskTitle("");
        setStatusTone("warning");
        setStatusMessage("一時追加中のタスク名を更新しました。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "タスク編集に失敗しました");
      }

      setEditingTaskId(null);
      setEditingTaskTitle("");
      setStatusTone("success");
      setStatusMessage("タスク名を更新しました");
      await loadRoom();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setWorkingTaskId(null);
    }
  }

  async function deleteTask(taskId: string) {
    if (workingTaskId) return;

    setWorkingTaskId(taskId);
    setMenuTarget(null);
    setErrorMessage(null);

    try {
      if (localTasks.some((task) => task.id === taskId)) {
        setLocalTasks((current) => current.filter((task) => task.id !== taskId));
        if (editingTaskId === taskId) {
          setEditingTaskId(null);
          setEditingTaskTitle("");
        }
        setStatusTone("warning");
        setStatusMessage("一時追加中のタスクを削除しました。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/tasks/${taskId}`, {
        method: "DELETE",
        timeoutMs: 15_000
      });
      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "タスク削除に失敗しました");
      }

      if (editingTaskId === taskId) {
        setEditingTaskId(null);
        setEditingTaskTitle("");
      }
      setStatusTone("success");
      setStatusMessage("タスクを削除しました");
      await loadRoom();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setWorkingTaskId(null);
    }
  }

  function startMessageEdit(messageId: string, currentBody: string) {
    setEditingMessageId(messageId);
    setEditingMessageBody(currentBody);
    setMenuTarget(null);
  }

  async function saveMessageEdit(messageId: string) {
    if (workingMessageId) return;
    const body = editingMessageBody.trim();
    if (!body) {
      setErrorMessage("メッセージを入力してください");
      return;
    }

    setWorkingMessageId(messageId);
    setErrorMessage(null);

    try {
      if (localMessages.some((message) => message.id === messageId)) {
        setLocalMessages((current) =>
          current.map((message) => (message.id === messageId ? { ...message, body } : message))
        );
        setEditingMessageId(null);
        setEditingMessageBody("");
        setStatusTone("warning");
        setStatusMessage("一時追加中のメッセージを更新しました。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
        timeoutMs: 15_000
      });

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "メッセージ編集に失敗しました");
      }

      setEditingMessageId(null);
      setEditingMessageBody("");
      setStatusTone("success");
      setStatusMessage("メッセージを更新しました");
      await loadRoom();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setWorkingMessageId(null);
    }
  }

  async function deleteMessage(messageId: string) {
    if (workingMessageId) return;

    setWorkingMessageId(messageId);
    setMenuTarget(null);
    setErrorMessage(null);

    try {
      if (localMessages.some((message) => message.id === messageId)) {
        setLocalMessages((current) => current.filter((message) => message.id !== messageId));
        if (editingMessageId === messageId) {
          setEditingMessageId(null);
          setEditingMessageBody("");
        }
        setStatusTone("warning");
        setStatusMessage("一時追加中のメッセージを削除しました。");
        return;
      }

      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(`/api/messages/${messageId}`, {
        method: "DELETE",
        timeoutMs: 15_000
      });
      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "メッセージ削除に失敗しました");
      }

      if (editingMessageId === messageId) {
        setEditingMessageId(null);
        setEditingMessageBody("");
      }
      setStatusTone("success");
      setStatusMessage("メッセージを削除しました");
      await loadRoom();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setWorkingMessageId(null);
    }
  }

  async function handleCreateAvailability(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingAvailability) return;

    if (availabilityEndHour <= availabilityStartHour) {
      setErrorMessage("終了時間は開始時間より後にしてください");
      return;
    }

    if (!currentUserId && room) {
      setLocalAvailabilitySlots((current) => [
        ...current,
        makeLocalAvailabilitySlot({
          projectId: room.projectId,
          userId: "demo-you",
          userName: "あなた（デモ）",
          dayOfWeek: availabilityDayOfWeek,
          startHour: availabilityStartHour,
          endHour: availabilityEndHour
        })
      ]);
      setErrorMessage(null);
      setStatusTone("warning");
      setStatusMessage("デモとして参加可能時間を追加しました");
      return;
    }

    setSavingAvailability(true);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<AvailabilityCreateResponse | ApiErrorResponse>(
        `/api/projects/${projectId}/availability`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            dayOfWeek: availabilityDayOfWeek,
            startHour: availabilityStartHour,
            endHour: availabilityEndHour
          }),
          timeoutMs: 15_000
        }
      );

      if (!response.ok) {
        const errorJson = json as ApiErrorResponse;
        if (response.status === 401 || errorJson.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        if (room) {
          setLocalAvailabilitySlots((current) => [
            ...current,
            makeLocalAvailabilitySlot({
              projectId: room.projectId,
              userId: currentUserId ?? "local-you",
              userName: "あなた",
              dayOfWeek: availabilityDayOfWeek,
              startHour: availabilityStartHour,
              endHour: availabilityEndHour
            })
          ]);
          setErrorMessage(null);
          setStatusTone("warning");
          setStatusMessage("サーバー保存に失敗したため、この端末上に一時追加しました");
          return;
        }
        throw new Error(errorJson.error?.message ?? "参加可能時間の保存に失敗しました");
      }

      const result = json as AvailabilityCreateResponse;
      if (result.persistence === "server") {
        setStatusTone("success");
        setStatusMessage("参加可能時間を保存しました");
        await loadRoom();
        return;
      }

      setLocalAvailabilitySlots((current) => {
        if (current.some((slot) => slot.id === result.slot.id)) return current;
        return [...current, result.slot];
      });
      setErrorMessage(null);
      setStatusTone("warning");
      setStatusMessage(
        result.persistence === "local_only"
          ? "ローカル環境で参加可能時間を追加しました"
          : "サーバー保存に失敗したため、この端末上に一時追加しました"
      );
    } catch (error) {
      if (room) {
        setLocalAvailabilitySlots((current) => [
          ...current,
          makeLocalAvailabilitySlot({
            projectId: room.projectId,
            userId: currentUserId ?? "local-you",
            userName: "あなた",
            dayOfWeek: availabilityDayOfWeek,
            startHour: availabilityStartHour,
            endHour: availabilityEndHour
          })
        ]);
        setErrorMessage(null);
        setStatusTone("warning");
        setStatusMessage("サーバー保存に失敗したため、この端末上に一時追加しました");
      } else {
        setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
      }
    } finally {
      setSavingAvailability(false);
    }
  }

  async function handleDeleteAvailability(slotId: string) {
    if (deletingAvailabilityId) return;

    if (!currentUserId) {
      setLocalAvailabilitySlots((current) => current.filter((slot) => slot.id !== slotId));
      return;
    }

    if (localAvailabilitySlots.some((slot) => slot.id === slotId)) {
      setLocalAvailabilitySlots((current) => current.filter((slot) => slot.id !== slotId));
      return;
    }

    setDeletingAvailabilityId(slotId);
    setErrorMessage(null);

    try {
      const { response, data: json } = await fetchJsonWithTimeout<ApiErrorResponse>(
        `/api/projects/${projectId}/availability/${slotId}`,
        {
          method: "DELETE",
          timeoutMs: 15_000
        }
      );

      if (!response.ok) {
        if (response.status === 401 || json.error?.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/projects/${projectId}/room`)}`);
          return;
        }
        throw new Error(json.error?.message ?? "参加可能時間の削除に失敗しました");
      }

      await loadRoom();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "不明なエラーが発生しました");
    } finally {
      setDeletingAvailabilityId(null);
    }
  }

  function requestDeleteTask(taskId: string) {
    const task = room?.tasks.find((item) => item.id === taskId);
    if (!task) return;
    setMenuTarget(null);
    setConfirmDialog({ kind: "delete-task", id: taskId, title: task.title });
  }

  function requestDeleteMessage(messageId: string) {
    setMenuTarget(null);
    setConfirmDialog({ kind: "delete-message", id: messageId });
  }

  async function confirmDelete() {
    if (!confirmDialog) return;
    const dialog = confirmDialog;
    setConfirmDialog(null);

    if (dialog.kind === "delete-task") {
      await deleteTask(dialog.id);
      return;
    }

    await deleteMessage(dialog.id);
  }

  if (loading) {
    return <main className="mx-auto max-w-5xl rounded-2xl bg-white p-6 shadow-card">ルームを読み込み中...</main>;
  }

  if (!room) {
    return (
      <main className="mx-auto max-w-5xl rounded-2xl bg-white p-6 shadow-card">
        <p className="text-sm font-medium text-coral">{errorMessage ?? "ルームが見つかりません"}</p>
        <button
          type="button"
          onClick={() => void loadRoom()}
          className="tap-target tap-feedback mt-3 rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink"
        >
          再試行
        </button>
      </main>
    );
  }

  const selectedTask =
    menuTarget?.kind === "task" ? roomWithAvailability?.tasks.find((task) => task.id === menuTarget.id) ?? null : null;
  const selectedMessage =
    menuTarget?.kind === "message"
      ? roomWithAvailability?.messages.find((message) => message.id === menuTarget.id) ?? null
      : null;
  const hasFloatingLayer = menuTarget !== null || confirmDialog !== null || availabilityDetailDialog !== null;

  return (
    <main className="mx-auto space-y-5">
      {hasFloatingLayer ? (
        <button
          type="button"
          aria-label="ダイアログを閉じる"
          onClick={() => {
            setMenuTarget(null);
            setConfirmDialog(null);
            setAvailabilityDetailDialog(null);
          }}
          className="fixed inset-0 z-50 cursor-default bg-black/35"
        />
      ) : null}
      {menuTarget && (selectedTask || selectedMessage) ? (
        <section className="fixed inset-x-2 bottom-[calc(var(--mobile-bottom-nav-clearance)+0.5rem)] z-[70] mx-auto w-auto max-w-xl rounded-2xl bg-white p-4 shadow-card sm:inset-x-4 sm:bottom-4">
          <p className="mb-3 text-sm font-semibold text-ink">
            {menuTarget.kind === "task" ? "タスク操作" : "メッセージ操作"}
          </p>
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => {
                if (menuTarget.kind === "task" && selectedTask) {
                  startTaskEdit(selectedTask.id, selectedTask.title);
                  return;
                }
                if (menuTarget.kind === "message" && selectedMessage) {
                  startMessageEdit(selectedMessage.id, selectedMessage.body);
                }
              }}
              className="tap-target tap-feedback w-full rounded-xl bg-ink/10 px-4 py-3 text-left text-sm font-semibold text-ink"
            >
              編集する
            </button>
            <button
              type="button"
              onClick={() => {
                if (menuTarget.kind === "task" && selectedTask) {
                  requestDeleteTask(selectedTask.id);
                  return;
                }
                if (menuTarget.kind === "message" && selectedMessage) {
                  requestDeleteMessage(selectedMessage.id);
                }
              }}
              className="tap-target tap-feedback w-full rounded-xl bg-coral/10 px-4 py-3 text-left text-sm font-semibold text-coral"
            >
              削除する
            </button>
            <button
              type="button"
              onClick={() => setMenuTarget(null)}
              className="tap-target tap-feedback w-full rounded-xl bg-paper px-4 py-3 text-sm font-semibold text-ink"
            >
              キャンセル
            </button>
          </div>
        </section>
      ) : null}
      {confirmDialog ? (
        <section className="fixed inset-x-4 top-1/2 z-[80] mx-auto w-[calc(100%-2rem)] max-w-md -translate-y-1/2 rounded-2xl bg-white p-4 shadow-card">
          <p className="text-base font-semibold text-ink">削除してもよいですか？</p>
          <p className="mt-2 text-sm text-ink/70">
            {confirmDialog.kind === "delete-task"
              ? `タスク「${confirmDialog.title}」を削除します。この操作は取り消せません。`
              : "このメッセージを削除します。この操作は取り消せません。"}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmDialog(null)}
              className="tap-target tap-feedback rounded-xl bg-paper px-3 py-2 text-sm font-semibold text-ink"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              disabled={workingTaskId !== null || workingMessageId !== null}
              className="tap-target tap-feedback rounded-xl bg-coral px-3 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              削除する
            </button>
          </div>
        </section>
      ) : null}
      {availabilityDetailDialog ? (
        <section className="fixed inset-x-4 top-1/2 z-[80] mx-auto w-[calc(100%-2rem)] max-w-md -translate-y-1/2 rounded-2xl bg-white p-4 shadow-card">
          <p className="text-base font-semibold text-ink">参加できるメンバー</p>
          <p className="mt-2 text-sm font-medium text-ink">{availabilityDetailDialog.label}</p>
          <p className="mt-1 text-sm text-ink/70">{availabilityDetailDialog.count}人が参加可能です。</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {availabilityDetailDialog.names.map((name) => (
              <span key={name} className="rounded-full bg-paper px-3 py-1 text-sm font-semibold text-ink">
                {name}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setAvailabilityDetailDialog(null)}
            className="tap-target tap-feedback mt-4 w-full rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-paper"
          >
            閉じる
          </button>
        </section>
      ) : null}
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <MobileBackButton fallbackHref={`/projects/${projectId}`} className="mb-3" />
            <h2 className="font-[var(--font-heading)] text-2xl font-semibold">{room.title}</h2>
            <p className="text-sm text-ink/70">プロジェクトルーム: タスク進行とメッセージ共有</p>
          </div>
          {ADVICE_PUBLIC_ENABLED ? (
            <div className="flex flex-wrap gap-2 text-xs">
              <Link
                href={`/advice/new?type=ai&projectId=${projectId}`}
                className="tap-target tap-feedback inline-flex items-center rounded-full bg-mint px-3 py-1 font-semibold text-paper"
              >
                AIに相談
              </Link>
              <Link
                href={`/advice/new?type=human&projectId=${projectId}`}
                className="tap-target tap-feedback inline-flex items-center rounded-full bg-coral px-3 py-1 font-semibold text-paper"
              >
                アドバイザーに相談
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      {errorMessage ? <p className="hidden rounded-xl bg-coral/10 px-3 py-2 text-sm font-medium text-coral sm:block">{errorMessage}</p> : null}
      {statusMessage ? (
        <p
          className={`hidden rounded-xl px-3 py-2 text-sm font-medium sm:block ${
            statusTone === "success"
              ? "bg-mint/10 text-mint"
              : statusTone === "warning"
                ? "bg-amber/20 text-ink"
                : "bg-coral/10 text-coral"
          }`}
        >
          {statusMessage}
        </p>
      ) : null}
      <div className="sm:hidden">
        <FeedbackToast message={errorMessage} tone="error" onClose={() => setErrorMessage(null)} />
        <FeedbackToast message={statusMessage} tone={statusTone} onClose={() => setStatusMessage(null)} />
      </div>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-card sm:p-5">
        <div>
          <h3 className="font-[var(--font-heading)] text-lg font-semibold">実行ルームの保存状態</h3>
          <p className="text-sm text-ink/70">いまの操作が本保存か、一時状態かを先に分かるようにしています。</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {([
            {
              title: "参加可能時間",
              tone: availabilitySaveTone,
              note: availabilitySaveTone === "temporary" ? "Supabase 保存に失敗した場合は一時追加に切り替わります。" : undefined
            },
            {
              title: "タスク",
              tone: taskSaveTone,
              note: currentUserId ? "作成・編集・削除は実行ルームに本保存されます。" : "ログインすると作成・編集・削除ができます。"
            },
            {
              title: "メッセージ",
              tone: messageSaveTone,
              note: currentUserId ? "送信・編集・削除は本保存されます。" : "ログインすると送信・編集・削除ができます。"
            }
          ] as { title: string; tone: SaveStateTone; note?: string }[]).map((item) => {
            const presentation = getSaveStatePresentation(item.tone);
            return (
              <article key={item.title} className="rounded-xl bg-paper p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">{item.title}</p>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${presentation.className}`}>
                    {presentation.label}
                  </span>
                </div>
                <p className="mt-2 text-xs text-ink/70">{presentation.description}</p>
                {item.note ? <p className="mt-1 text-[11px] text-ink/55">{item.note}</p> : null}
              </article>
            );
          })}
        </div>
      </section>

      <section className="min-w-0 space-y-4 overflow-hidden rounded-2xl bg-white p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-[var(--font-heading)] text-xl font-semibold">参加可能時間</h3>
            <p className="text-sm text-ink/70">今週動ける時間を共有して、進めやすい時間帯を見つけます。</p>
          </div>
          <div className="grid w-full gap-2 text-xs sm:flex sm:w-auto sm:flex-wrap">
            <span className="rounded-full bg-paper px-3 py-1 font-semibold text-ink">
              登録済みメンバー {availabilitySummary?.registeredMembers ?? 0}人
            </span>
            <span className="rounded-full bg-paper px-3 py-1 font-semibold text-ink">
              自分の登録 {availabilitySummary?.mySlotCount ?? 0}件
            </span>
            {!currentUserId && effectiveAvailabilitySlots.length > 0 ? (
              <span className="rounded-full bg-amber/30 px-3 py-1 font-semibold text-ink">
                サンプル表示中
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (bestOverlapDetail) {
                  openAvailabilityDetail(bestOverlapDetail.label, bestOverlapDetail.names);
                }
              }}
              disabled={!bestOverlapDetail}
              className="rounded-full bg-mint/15 px-3 py-1 text-left font-semibold text-ink disabled:cursor-default disabled:opacity-80"
            >
              {availabilitySummary?.bestOverlap
                ? `重なり最多 ${availabilitySummary.bestOverlap.label} (${availabilitySummary.bestOverlap.count}人)`
                : "まだ重なりはありません"}
            </button>
          </div>
        </div>

        <section className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4 rounded-xl bg-paper p-4">
            <form className="space-y-3" onSubmit={handleCreateAvailability}>
              <p className="text-sm font-semibold text-ink">今週の参加可能時間を追加</p>
              {!currentUserId ? (
                <div className="rounded-lg bg-white px-3 py-2 text-xs text-ink/70">
                  いまは未ログインのため、下の追加はデモ表示です。ログインすると本保存できます。
                </div>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
                <label className="grid gap-1 text-sm">
                  <span className="text-ink/70">曜日</span>
                  <select
                    className="rounded-lg border border-ink/20 bg-white px-3 py-2 text-base sm:text-sm"
                    value={availabilityDayOfWeek}
                    onChange={(event) => setAvailabilityDayOfWeek(Number(event.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7)}
                  >
                    {dayLabels.map((label, index) => (
                      <option key={label} value={index + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-ink/70">開始</span>
                  <select
                    className="rounded-lg border border-ink/20 bg-white px-3 py-2 text-base sm:text-sm"
                    value={availabilityStartHour}
                    onChange={(event) => setAvailabilityStartHour(Number(event.target.value))}
                  >
                    {hours.filter((hour) => hour <= 23).map((hour) => (
                      <option key={hour} value={hour}>
                        {formatHour(hour)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-ink/70">終了</span>
                  <select
                    className="rounded-lg border border-ink/20 bg-white px-3 py-2 text-base sm:text-sm"
                    value={availabilityEndHour}
                    onChange={(event) => setAvailabilityEndHour(Number(event.target.value))}
                  >
                    {hours.map((hour) => (
                      <option key={hour} value={hour}>
                        {formatHour(hour)}
                      </option>
                    ))}
                    <option value={24}>24:00</option>
                  </select>
                </label>
              </div>
              <button
                type="submit"
                disabled={savingAvailability}
                aria-busy={savingAvailability}
                className="tap-target tap-feedback w-full rounded-lg bg-ink px-3 py-2.5 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingAvailability ? "保存中..." : currentUserId ? "参加可能時間を追加" : "デモで参加可能時間を追加"}
              </button>
            </form>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">自分の登録済み枠</p>
              {myAvailabilitySlots.length === 0 ? <p className="text-xs text-ink/60">まだ登録がありません</p> : null}
              {myAvailabilitySlots.map((slot) => (
                <div key={slot.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
                  <div>
                    <p className="font-semibold text-ink">
                      {formatDay(slot.dayOfWeek)} {formatHour(slot.startHour)}-{formatHour(slot.endHour)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAvailability(slot.id)}
                    disabled={deletingAvailabilityId !== null}
                    className="tap-target tap-feedback rounded-full bg-coral/10 px-3 py-1 text-xs font-semibold text-coral disabled:opacity-60"
                  >
                    {deletingAvailabilityId === slot.id ? "削除中..." : "削除"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl bg-paper p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-ink">おすすめ時間</p>
                {topOverlapSlots.length > 0 ? (
                  <span className="rounded-full bg-mint/15 px-2.5 py-1 text-[11px] font-semibold text-ink">
                    まずは上から確認
                  </span>
                ) : null}
              </div>
              {topOverlapSlots.length === 0 ? (
                <p className="rounded-lg bg-white px-3 py-2 text-xs text-ink/60">まだ参加可能時間の重なりはありません</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-3">
                  {topOverlapSlots.map((slot, index) => (
                    <button
                      type="button"
                      key={slot.label}
                      onClick={() => openAvailabilityDetail(slot.label, slot.names)}
                      className={`block w-full rounded-xl px-3 py-3 text-left text-xs text-ink ${
                        index === 0 ? "bg-mint/20 ring-1 ring-mint/30" : "bg-white"
                      }`}
                    >
                      <p className="font-semibold">
                        {index === 0 ? "最優先 " : `候補${index + 1} `}
                        {slot.label} ・ {slot.count}人参加可能
                      </p>
                      <p className="mt-1 text-ink/60">{slot.names.join(" / ")}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">未登録メンバー</p>
              {unregisteredMemberNames.length === 0 ? (
                <p className="rounded-lg bg-white px-3 py-2 text-xs text-ink/60">全員が参加可能時間を登録しています</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {unregisteredMemberNames.map((name) => (
                    <span key={name} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink/70">
                      {name}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs font-medium text-ink/60 sm:hidden">横にスクロールして今週の重なりを見られます。</p>
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <div className="min-w-[560px] space-y-2 sm:min-w-0">
                <div className="grid grid-cols-[48px_repeat(7,minmax(56px,1fr))] gap-2 text-xs font-semibold text-ink/70 sm:grid-cols-[64px_repeat(7,minmax(72px,1fr))]">
                  <div className="sticky left-0 z-20 rounded-lg bg-paper" />
                  {dayLabels.map((label) => (
                    <div key={label} className="rounded-lg bg-white px-1 py-2 text-center sm:px-2">
                      {label}
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  {hours.map((hour) => (
                    <div key={hour} className="grid grid-cols-[48px_repeat(7,minmax(56px,1fr))] gap-2 sm:grid-cols-[64px_repeat(7,minmax(72px,1fr))]">
                      <div className="sticky left-0 z-10 flex items-start justify-end rounded-lg bg-paper pr-1 pt-2 text-[10px] font-semibold text-ink/60 sm:text-[11px]">
                        {formatHour(hour)}
                      </div>
                      {dayLabels.map((label, index) => {
                        const dayOfWeek = index + 1;
                        const key = `${dayOfWeek}-${hour}`;
                        const slots = groupedAvailability.get(key) ?? [];
                        const count = slots.length;
                        const toneClass =
                          count >= 3
                            ? "bg-mint/80 text-paper"
                            : count === 2
                              ? "bg-mint/35 text-ink"
                              : count === 1
                                ? "bg-white text-ink"
                                : "bg-white/60 text-ink/40";

                        return (
                          <button
                            type="button"
                            key={`${label}-${hour}`}
                            disabled={count === 0}
                            onClick={() =>
                              openAvailabilityDetail(
                                `${formatDay(dayOfWeek)} ${formatHour(hour)}-${formatHour(hour + 1)}`,
                                [...new Set(slots.map((slot) => slot.userName))]
                              )
                            }
                            className={`min-h-[44px] rounded-lg border border-ink/10 px-1.5 py-1.5 text-left sm:min-h-[56px] sm:px-2 sm:py-2 ${toneClass} ${count === 0 ? "cursor-default" : "tap-target tap-feedback"}`}
                          >
                            {count === 0 ? <span className="text-[10px] sm:text-[11px]">-</span> : null}
                            {count > 0 ? (
                              <div className="space-y-0.5 sm:space-y-1">
                                <p className="text-[10px] font-semibold sm:text-[11px]">{count}人参加可</p>
                                <p className="line-clamp-2 text-[10px] leading-tight sm:text-[11px]">
                                  {slots
                                    .slice(0, 2)
                                    .map((slot) => slot.userName)
                                    .join(" / ")}
                                  {count > 2 ? "..." : ""}
                                </p>
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </section>

      <section className="grid gap-4 sm:gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-card">
          <h3 className="font-[var(--font-heading)] text-xl font-semibold">タスク</h3>

          <form className="grid gap-2 rounded-xl border border-ink/15 p-3 sm:grid-cols-[1fr_180px_auto]" onSubmit={handleCreateTask}>
            {!currentUserId ? (
              <div className="sm:col-span-3 rounded-lg bg-paper px-3 py-2 text-xs text-ink/70">
                いまは未ログインのため、タスク追加はデモ表示です。ログインすると本保存できます。
              </div>
            ) : null}
            <input
              className="rounded-lg border border-ink/20 px-3 py-2 text-base sm:text-sm"
              placeholder="新しいタスク"
              value={taskTitle}
              onChange={(event) => setTaskTitle(event.target.value)}
            />
            <input
              className="rounded-lg border border-ink/20 px-3 py-2 text-base sm:text-sm"
              placeholder="担当者 (任意)"
              value={taskAssignee}
              onChange={(event) => setTaskAssignee(event.target.value)}
            />
            <button
              type="submit"
              disabled={creatingTask}
              aria-busy={creatingTask}
              className="tap-target tap-feedback rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creatingTask ? "作成中..." : currentUserId ? "追加" : "デモで追加"}
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(["todo", "doing", "done"] as ProjectRoomTaskStatus[]).map((status) => (
              <div key={status} className="rounded-xl bg-paper p-3">
                <p className="mb-2 text-sm font-semibold">{statusLabels[status]}</p>
                <div className="space-y-2">
                  {tasksByStatus[status].length === 0 ? <p className="text-xs text-ink/60">タスクなし</p> : null}
                  {tasksByStatus[status].map((task) => (
                    <article key={task.id} className="relative space-y-1 rounded-lg bg-white p-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        {editingTaskId === task.id ? (
                          <input
                            className="w-full rounded border border-ink/20 px-2 py-1 text-base sm:text-xs"
                            value={editingTaskTitle}
                            onChange={(event) => setEditingTaskTitle(event.target.value)}
                          />
                        ) : (
                          <p className="break-words font-medium text-ink">{task.title}</p>
                        )}
                        <div className="relative">
                          <button
                            type="button"
                            aria-label="タスクメニュー"
                            aria-haspopup="menu"
                            aria-expanded={menuTarget?.kind === "task" && menuTarget.id === task.id}
                            onClick={() => setMenuTarget((current) => (current?.kind === "task" && current.id === task.id ? null : { kind: "task", id: task.id }))}
                            className="tap-target tap-feedback inline-flex h-9 w-9 items-center justify-center rounded-full text-base leading-none text-ink/70 hover:bg-ink/10"
                          >
                            ⋯
                          </button>
                        </div>
                      </div>
                      {editingTaskId === task.id ? (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => void saveTaskEdit(task.id)}
                            disabled={workingTaskId !== null}
                            className="tap-target tap-feedback rounded-full bg-ink px-3 py-1.5 text-xs text-paper disabled:opacity-60"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTaskId(null);
                              setEditingTaskTitle("");
                            }}
                            disabled={workingTaskId !== null}
                            className="tap-target tap-feedback rounded-full bg-ink/10 px-3 py-1.5 text-xs text-ink disabled:opacity-60"
                          >
                            キャンセル
                          </button>
                        </div>
                      ) : null}
                      {task.assigneeName ? <p className="text-ink/70">担当: {task.assigneeName}</p> : null}
                      <div className="flex flex-wrap gap-1">
                        {(["todo", "doing", "done"] as ProjectRoomTaskStatus[]).map((next) => (
                          <button
                            key={next}
                            type="button"
                            disabled={workingTaskId !== null || editingTaskId === task.id}
                            onClick={() => updateTaskStatus(task.id, next)}
                            aria-busy={workingTaskId === task.id}
                            className={`tap-target tap-feedback rounded-full px-2.5 py-1 text-[11px] disabled:cursor-not-allowed disabled:opacity-60 ${
                              task.status === next ? statusPillClass[next] : "bg-ink/10 text-ink"
                            }`}
                          >
                            {statusLabels[next]}
                          </button>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-card">
          <h3 className="font-[var(--font-heading)] text-xl font-semibold">メッセージ</h3>
          <div className="max-h-[52vh] space-y-2 overflow-auto rounded-xl bg-paper p-3 lg:max-h-[360px]">
            {roomWithAvailability?.messages.length === 0 ? <p className="text-xs text-ink/60">まだメッセージはありません</p> : null}
            {(roomWithAvailability?.messages ?? []).map((message) => (
              <article key={message.id} className="rounded-lg bg-white p-2 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-ink/70">{message.senderName}</p>
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="メッセージメニュー"
                      aria-haspopup="menu"
                      aria-expanded={menuTarget?.kind === "message" && menuTarget.id === message.id}
                      onClick={() =>
                        setMenuTarget((current) =>
                          current?.kind === "message" && current.id === message.id ? null : { kind: "message", id: message.id }
                        )
                      }
                      className="tap-target tap-feedback inline-flex h-9 w-9 items-center justify-center rounded-full text-base leading-none text-ink/70 hover:bg-ink/10"
                    >
                      ⋯
                    </button>
                  </div>
                </div>
                {editingMessageId === message.id ? (
                  <div className="space-y-1">
                    <textarea
                      className="w-full rounded border border-ink/20 px-2 py-1 text-base sm:text-sm"
                      value={editingMessageBody}
                      onChange={(event) => setEditingMessageBody(event.target.value)}
                    />
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => void saveMessageEdit(message.id)}
                        disabled={workingMessageId !== null}
                        className="tap-target tap-feedback rounded-full bg-ink px-3 py-1.5 text-xs text-paper disabled:opacity-60"
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMessageId(null);
                          setEditingMessageBody("");
                        }}
                        disabled={workingMessageId !== null}
                        className="tap-target tap-feedback rounded-full bg-ink/10 px-3 py-1.5 text-xs text-ink disabled:opacity-60"
                      >
                        キャンセル
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="break-words whitespace-pre-wrap">{message.body}</p>
                )}
                <p className="text-[11px] text-ink/50">{formatDate(message.createdAt)}</p>
              </article>
            ))}
          </div>

          <form className="mobile-submit-dock flex flex-col gap-2 sm:flex-row" onSubmit={handleSendMessage}>
            {!currentUserId ? (
              <div className="rounded-lg bg-paper px-3 py-2 text-xs text-ink/70 sm:basis-full">
                いまは未ログインのため、メッセージ送信はデモ表示です。ログインすると本保存できます。
              </div>
            ) : null}
            <input
              className="w-full rounded-lg border border-ink/20 px-3 py-2 text-base sm:text-sm"
              placeholder="メッセージを入力"
              value={messageBody}
              onChange={(event) => setMessageBody(event.target.value)}
            />
            <button
              type="submit"
              disabled={sendingMessage}
              aria-busy={sendingMessage}
              className="tap-target tap-feedback rounded-lg bg-ink px-3 py-3 text-sm font-semibold text-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sendingMessage ? "送信中..." : currentUserId ? "送信" : "デモで送信"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
