import { randomUUID } from "crypto";
import { SupabaseClient } from "@supabase/supabase-js";
import { DEMO_USER_EMAIL, DEMO_USER_ID, DEMO_USER_NAME } from "@/lib/auth/store";
import type { PublicUser } from "@/lib/auth/store";
import type {
  AdviceMessage,
  AdviceReview,
  AdviceSenderRole,
  AdviceSession,
  AdviceSessionDraft
} from "@/lib/advice/types";
import { ensureUsersAndProfiles } from "@/lib/repositories/supabase-identity";
import { maybeGetServerSupabaseClient } from "@/lib/supabase/server";
import { SEED_ADVICE_SESSION_ID, SEED_PROJECT_IDS } from "@/lib/projects/seed-project-ids";
import { ensureSeedProjectsPersisted } from "@/lib/projects/seed-project-persistence";

type AdviceStore = Map<string, AdviceSession>;

type SessionRow = {
  id: string;
  project_id: string | null;
  requester_id: string;
  advisor_id: string | null;
  type: "ai" | "human";
  title: string;
  prompt_context: string;
  commitment_level_snapshot: number | null;
  price_yen: number;
  status: string;
  created_at: string;
};

type MessageRow = {
  id: string;
  session_id: string;
  sender_type: "requester" | "ai" | "advisor";
  body: string;
  created_at: string;
};

type ReviewRow = {
  id: string;
  rating: number;
  usefulness_score: number;
  commitment_alignment_score: number;
  comment: string | null;
  created_at: string;
};

type PaymentRow = {
  payment_status: "pending" | "paid" | "failed" | "refunded";
};

type AdviceActor = Pick<PublicUser, "id" | "name" | "email">;

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroAdviceStore: AdviceStore | undefined;
  // eslint-disable-next-line no-var
  var __koreyaroAdviceSeedPromise: Promise<void> | undefined;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getStore(): AdviceStore {
  if (!globalThis.__koreyaroAdviceStore) {
    globalThis.__koreyaroAdviceStore = new Map<string, AdviceSession>();

    const seededId = SEED_ADVICE_SESSION_ID;
    const createdAt = nowIso();
    globalThis.__koreyaroAdviceStore.set(seededId, {
      id: seededId,
      requesterId: DEMO_USER_ID,
      type: "ai",
      status: "answered",
      title: "募集前に実行リスクを整理したい",
      promptContext: "責任レベル8案件。最初の1週間の優先事項を知りたい。",
      priceYen: 300,
      checkoutStatus: "paid",
      messages: [
        {
          id: "m1",
          role: "requester",
          body: "責任レベル8案件です。最初の1週間で何を優先すべきですか？",
          createdAt
        },
        {
          id: "m2",
          role: "advisor",
          body: "初動は『役割確定・期限確定・リスク1位の潰し込み』を優先してください。",
          createdAt
        }
      ],
      createdAt,
      updatedAt: createdAt
    });
  }

  return globalThis.__koreyaroAdviceStore;
}

function canUseLocalFallback(): boolean {
  return process.env.NODE_ENV !== "production";
}

function createLocalAdviceSession(
  draft: AdviceSessionDraft & { priceYen: number },
  actor: AdviceActor
): AdviceSession {
  const store = getStore();
  const id = randomUUID();
  const createdAt = nowIso();

  const session: AdviceSession = {
    id,
    requesterId: actor.id,
    type: draft.type,
    status: "awaiting_payment",
    title: draft.title,
    promptContext: draft.promptContext,
    priceYen: draft.priceYen,
    projectId: draft.projectId,
    advisorId: draft.advisorId,
    commitmentLevelSnapshot: draft.commitmentLevelSnapshot,
    messages: [],
    createdAt,
    updatedAt: createdAt
  };

  store.set(id, session);
  return session;
}

function markLocalAdviceCheckoutCreated(id: string): AdviceSession | null {
  const store = getStore();
  const current = store.get(id);
  if (!current) return null;

  const updated: AdviceSession = {
    ...current,
    checkoutStatus: "created",
    status: "active",
    updatedAt: nowIso()
  };

  if (updated.messages.length === 0) {
    const kickoff: AdviceMessage = {
      id: randomUUID(),
      role: "advisor",
      body: "決済を確認しました。まず目的・期限・責任分担の3点を確定しましょう。",
      createdAt: nowIso()
    };
    updated.messages = [kickoff];
  }

  store.set(id, updated);
  return updated;
}

function mapAdviceStatus(status: string): AdviceSession["status"] {
  if (status === "awaiting_payment" || status === "active" || status === "answered" || status === "closed") {
    return status;
  }
  return "closed";
}

function mapAdviceMessage(row: MessageRow): AdviceMessage {
  return {
    id: row.id,
    role: row.sender_type === "requester" ? "requester" : "advisor",
    body: row.body,
    createdAt: row.created_at
  };
}

function mapAdviceReview(row: ReviewRow): AdviceReview {
  return {
    id: row.id,
    rating: row.rating,
    usefulnessScore: row.usefulness_score,
    commitmentAlignmentScore: row.commitment_alignment_score,
    comment: row.comment ?? "",
    createdAt: row.created_at
  };
}

function mapCheckoutStatus(payment: PaymentRow | null): AdviceSession["checkoutStatus"] {
  if (!payment) return undefined;
  if (payment.payment_status === "paid") return "paid";
  return "created";
}

function buildAdviceSession(
  session: SessionRow,
  messages: MessageRow[],
  review: ReviewRow | null,
  payment: PaymentRow | null
): AdviceSession {
  const reviewMapped = review ? mapAdviceReview(review) : undefined;
  const messageMapped = messages.map(mapAdviceMessage);
  const updatedAtCandidates = [session.created_at, ...messages.map((message) => message.created_at)];
  const updatedAt = updatedAtCandidates.sort().at(-1) ?? session.created_at;

  return {
    id: session.id,
    requesterId: session.requester_id,
    type: session.type,
    status: mapAdviceStatus(session.status),
    title: session.title,
    promptContext: session.prompt_context,
    priceYen: session.price_yen,
    projectId: session.project_id ?? undefined,
    advisorId: session.advisor_id ?? undefined,
    commitmentLevelSnapshot: session.commitment_level_snapshot ?? undefined,
    checkoutStatus: mapCheckoutStatus(payment),
    messages: messageMapped,
    review: reviewMapped,
    createdAt: session.created_at,
    updatedAt
  };
}

async function resolveAdvisorId(supabase: SupabaseClient, advisorId: string | undefined): Promise<string | null> {
  if (!advisorId) return null;

  const { data, error } = await supabase.from("advisors").select("id").eq("id", advisorId).maybeSingle();

  if (error) {
    throw new Error(`advisor select failed: ${error.message}`);
  }

  if (!data) return null;
  return (data as { id: string }).id;
}

async function ensureSeedAdviceSessionPersisted(supabase: SupabaseClient): Promise<void> {
  if (!globalThis.__koreyaroAdviceSeedPromise) {
    globalThis.__koreyaroAdviceSeedPromise = (async () => {
      await ensureSeedProjectsPersisted(supabase);

      await ensureUsersAndProfiles(supabase, [
        {
          id: DEMO_USER_ID,
          email: DEMO_USER_EMAIL,
          name: DEMO_USER_NAME
        }
      ]);

      const { error: sessionError } = await supabase.from("advice_sessions").upsert(
        {
          id: SEED_ADVICE_SESSION_ID,
          project_id: SEED_PROJECT_IDS.p1,
          requester_id: DEMO_USER_ID,
          advisor_id: null,
          type: "ai",
          title: "募集前に実行リスクを整理したい",
          prompt_context: "責任レベル8案件。最初の1週間の優先事項を知りたい。",
          commitment_level_snapshot: 8,
          price_yen: 300,
          status: "answered"
        },
        { onConflict: "id" }
      );

      if (sessionError) {
        throw new Error(`seed advice session upsert failed: ${sessionError.message}`);
      }

      const { error: messageError } = await supabase.from("advice_messages").upsert(
        [
          {
            id: "88888888-8888-4888-8888-888888888881",
            session_id: SEED_ADVICE_SESSION_ID,
            sender_type: "requester",
            sender_user_id: DEMO_USER_ID,
            body: "責任レベル8案件です。最初の1週間で何を優先すべきですか？"
          },
          {
            id: "88888888-8888-4888-8888-888888888882",
            session_id: SEED_ADVICE_SESSION_ID,
            sender_type: "ai",
            sender_user_id: null,
            body: "初動は『役割確定・期限確定・リスク1位の潰し込み』を優先してください。"
          }
        ],
        { onConflict: "id" }
      );

      if (messageError) {
        throw new Error(`seed advice messages upsert failed: ${messageError.message}`);
      }

      const { error: paymentError } = await supabase.from("advice_payments").upsert(
        {
          id: "99999999-9999-4999-8999-999999999991",
          session_id: SEED_ADVICE_SESSION_ID,
          amount_yen: 300,
          fee_yen: 60,
          payout_yen: 240,
          payment_status: "paid",
          provider: "stripe"
        },
        { onConflict: "session_id" }
      );

      if (paymentError) {
        throw new Error(`seed advice payment upsert failed: ${paymentError.message}`);
      }
    })().catch((error) => {
      globalThis.__koreyaroAdviceSeedPromise = undefined;
      throw error;
    });
  }

  await globalThis.__koreyaroAdviceSeedPromise;
}

async function loadAdviceSessionFromSupabase(id: string): Promise<AdviceSession | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    return getStore().get(id) ?? null;
  }

  await ensureSeedAdviceSessionPersisted(supabase);

  const { data: sessionData, error: sessionError } = await supabase
    .from("advice_sessions")
    .select("id, project_id, requester_id, advisor_id, type, title, prompt_context, commitment_level_snapshot, price_yen, status, created_at")
    .eq("id", id)
    .maybeSingle();

  if (sessionError) {
    throw new Error(`advice session select failed: ${sessionError.message}`);
  }

  if (!sessionData) {
    return null;
  }

  const [messagesResult, reviewResult, paymentResult] = await Promise.all([
    supabase
      .from("advice_messages")
      .select("id, session_id, sender_type, body, created_at")
      .eq("session_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("advice_reviews")
      .select("id, rating, usefulness_score, commitment_alignment_score, comment, created_at")
      .eq("session_id", id)
      .maybeSingle(),
    supabase.from("advice_payments").select("payment_status").eq("session_id", id).maybeSingle()
  ]);

  if (messagesResult.error) {
    throw new Error(`advice messages select failed: ${messagesResult.error.message}`);
  }

  if (reviewResult.error) {
    throw new Error(`advice review select failed: ${reviewResult.error.message}`);
  }

  if (paymentResult.error) {
    throw new Error(`advice payment select failed: ${paymentResult.error.message}`);
  }

  return buildAdviceSession(
    sessionData as SessionRow,
    (messagesResult.data ?? []) as MessageRow[],
    (reviewResult.data as ReviewRow | null) ?? null,
    (paymentResult.data as PaymentRow | null) ?? null
  );
}

export async function createAdviceSession(
  draft: AdviceSessionDraft & { priceYen: number },
  requester?: AdviceActor
): Promise<AdviceSession> {
  const actor: AdviceActor = requester ?? {
    id: DEMO_USER_ID,
    name: DEMO_USER_NAME,
    email: DEMO_USER_EMAIL
  };

  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    return createLocalAdviceSession(draft, actor);
  }

  try {
    await ensureSeedAdviceSessionPersisted(supabase);

    await ensureUsersAndProfiles(supabase, [
      {
        id: actor.id,
        name: actor.name,
        email: actor.email
      }
    ]);

    const advisorId = await resolveAdvisorId(supabase, draft.advisorId);

    const { data, error } = await supabase
      .from("advice_sessions")
      .insert({
        id: randomUUID(),
        project_id: draft.projectId ?? null,
        requester_id: actor.id,
        advisor_id: advisorId,
        type: draft.type,
        title: draft.title,
        prompt_context: draft.promptContext,
        commitment_level_snapshot: draft.commitmentLevelSnapshot ?? null,
        price_yen: draft.priceYen,
        status: "awaiting_payment"
      })
      .select("id, project_id, requester_id, advisor_id, type, title, prompt_context, commitment_level_snapshot, price_yen, status, created_at")
      .single();

    if (error) {
      throw new Error(`advice session insert failed: ${error.message}`);
    }

    return buildAdviceSession(data as SessionRow, [], null, null);
  } catch (error) {
    if (!canUseLocalFallback()) {
      throw error;
    }
    // eslint-disable-next-line no-console
    console.warn("[advice] falling back to local store for createAdviceSession", {
      reason: error instanceof Error ? error.message : String(error)
    });
    return createLocalAdviceSession(draft, actor);
  }
}

export async function getAdviceSession(id: string): Promise<AdviceSession | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    return store.get(id) ?? null;
  }

  try {
    return await loadAdviceSessionFromSupabase(id);
  } catch {
    const store = getStore();
    return store.get(id) ?? null;
  }
}

export async function markAdviceCheckoutCreated(id: string): Promise<AdviceSession | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    return markLocalAdviceCheckoutCreated(id);
  }

  try {
    const session = await loadAdviceSessionFromSupabase(id);
    if (!session) return null;

    const { error: statusError } = await supabase.from("advice_sessions").update({ status: "active" }).eq("id", id);
    if (statusError) {
      throw new Error(`advice session checkout update failed: ${statusError.message}`);
    }

    const amount = session.priceYen;
    const fee = Math.floor(amount * 0.2);

    const { error: paymentError } = await supabase.from("advice_payments").upsert(
      {
        id: randomUUID(),
        session_id: id,
        amount_yen: amount,
        fee_yen: fee,
        payout_yen: amount - fee,
        payment_status: "pending",
        provider: "stripe"
      },
      { onConflict: "session_id" }
    );

    if (paymentError) {
      throw new Error(`advice payment upsert failed: ${paymentError.message}`);
    }

    const { count, error: countError } = await supabase
      .from("advice_messages")
      .select("id", { count: "exact", head: true })
      .eq("session_id", id);

    if (countError) {
      throw new Error(`advice messages count failed: ${countError.message}`);
    }

    if ((count ?? 0) === 0) {
      const { error: kickoffError } = await supabase.from("advice_messages").insert({
        id: randomUUID(),
        session_id: id,
        sender_type: session.type === "ai" ? "ai" : "advisor",
        sender_user_id: null,
        body: "決済を確認しました。まず目的・期限・責任分担の3点を確定しましょう。"
      });

      if (kickoffError) {
        throw new Error(`advice kickoff message insert failed: ${kickoffError.message}`);
      }
    }

    return loadAdviceSessionFromSupabase(id);
  } catch (error) {
    if (!canUseLocalFallback()) {
      throw error;
    }
    // eslint-disable-next-line no-console
    console.warn("[advice] falling back to local store for markAdviceCheckoutCreated", {
      reason: error instanceof Error ? error.message : String(error)
    });
    return markLocalAdviceCheckoutCreated(id);
  }
}

export async function addAdviceMessage(
  id: string,
  role: AdviceSenderRole,
  body: string,
  actor?: AdviceActor
): Promise<AdviceMessage | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const current = store.get(id);
    if (!current) return null;

    if (current.status === "closed") {
      return null;
    }

    const message: AdviceMessage = {
      id: randomUUID(),
      role,
      body,
      createdAt: nowIso()
    };

    const nextMessages = [...current.messages, message];
    const updated: AdviceSession = {
      ...current,
      status: role === "requester" ? "active" : "answered",
      messages: nextMessages,
      updatedAt: nowIso()
    };

    store.set(id, updated);
    return message;
  }

  const { data: sessionRow, error: sessionError } = await supabase
    .from("advice_sessions")
    .select("id, type, status, requester_id")
    .eq("id", id)
    .maybeSingle();

  if (sessionError) {
    throw new Error(`advice session select before message failed: ${sessionError.message}`);
  }

  if (!sessionRow) return null;

  const session = sessionRow as { id: string; type: "ai" | "human"; status: string; requester_id: string };
  if (session.status === "closed") return null;

  if (role === "requester") {
    const requester =
      actor ??
      ({
        id: session.requester_id,
        name: DEMO_USER_NAME,
        email: DEMO_USER_EMAIL
      } satisfies AdviceActor);

    await ensureUsersAndProfiles(supabase, [
      {
        id: requester.id,
        name: requester.name,
        email: requester.email
      }
    ]);
  }

  const senderType = role === "requester" ? "requester" : session.type === "ai" ? "ai" : "advisor";
  const senderUserId = role === "requester" ? actor?.id ?? session.requester_id : actor?.id ?? null;

  const { data, error } = await supabase
    .from("advice_messages")
    .insert({
      id: randomUUID(),
      session_id: id,
      sender_type: senderType,
      sender_user_id: senderUserId,
      body
    })
    .select("id, session_id, sender_type, body, created_at")
    .single();

  if (error) {
    throw new Error(`advice message insert failed: ${error.message}`);
  }

  const { error: statusError } = await supabase
    .from("advice_sessions")
    .update({ status: role === "requester" ? "active" : "answered" })
    .eq("id", id);

  if (statusError) {
    throw new Error(`advice status update after message failed: ${statusError.message}`);
  }

  return mapAdviceMessage(data as MessageRow);
}

export async function closeAdviceSession(id: string): Promise<AdviceSession | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const current = store.get(id);
    if (!current) return null;

    const updated: AdviceSession = {
      ...current,
      status: "closed",
      updatedAt: nowIso()
    };

    store.set(id, updated);
    return updated;
  }

  const { error } = await supabase.from("advice_sessions").update({ status: "closed" }).eq("id", id);

  if (error) {
    throw new Error(`advice close failed: ${error.message}`);
  }

  return loadAdviceSessionFromSupabase(id);
}

export async function addAdviceReview(
  id: string,
  payload: {
    rating: number;
    usefulnessScore: number;
    commitmentAlignmentScore: number;
    comment: string;
  },
  reviewer?: AdviceActor
): Promise<AdviceReview | null> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) {
    const store = getStore();
    const current = store.get(id);
    if (!current) return null;

    const review: AdviceReview = {
      id: randomUUID(),
      rating: payload.rating,
      usefulnessScore: payload.usefulnessScore,
      commitmentAlignmentScore: payload.commitmentAlignmentScore,
      comment: payload.comment,
      createdAt: nowIso()
    };

    const updated: AdviceSession = {
      ...current,
      review,
      updatedAt: nowIso()
    };

    store.set(id, updated);
    return review;
  }

  const actor: AdviceActor = reviewer ?? {
    id: DEMO_USER_ID,
    name: DEMO_USER_NAME,
    email: DEMO_USER_EMAIL
  };

  await ensureUsersAndProfiles(supabase, [
    {
      id: actor.id,
      name: actor.name,
      email: actor.email
    }
  ]);

  const row = {
    id: randomUUID(),
    session_id: id,
    reviewer_id: actor.id,
    rating: payload.rating,
    usefulness_score: payload.usefulnessScore,
    commitment_alignment_score: payload.commitmentAlignmentScore,
    comment: payload.comment
  };

  const { data, error } = await supabase
    .from("advice_reviews")
    .upsert(row, { onConflict: "session_id" })
    .select("id, rating, usefulness_score, commitment_alignment_score, comment, created_at")
    .maybeSingle();

  if (error) {
    throw new Error(`advice review upsert failed: ${error.message}`);
  }

  if (!data) return null;

  return mapAdviceReview(data as ReviewRow);
}
