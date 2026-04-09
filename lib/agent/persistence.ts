import { randomUUID } from "crypto";
import { SupabaseClient } from "@supabase/supabase-js";
import { AgentActionRequest, AgentActionResult } from "@/lib/domain/agent-actions";
import { redactSensitive } from "@/lib/agent/redaction";
import { maybeGetServerSupabaseClient } from "@/lib/supabase/server";

type PersistParams = {
  request: AgentActionRequest;
  result: AgentActionResult;
};

type ErrorResponse = {
  error: { message: string } | null;
};

const MAX_RETRIES = 2;
const MAX_ERROR_MESSAGE_LENGTH = 500;

function sanitizeErrorMessage(message: string): string {
  const patterns = [
    /authorization\s*:\s*[^\s,;]+/gi,
    /bearer\s+[A-Za-z0-9._~+/-]+/gi,
    /(api[_-]?key|token|secret|signature|password)\s*[:=]\s*[^\s,;]+/gi
  ];

  let sanitized = message;
  for (const pattern of patterns) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }

  if (sanitized.length > MAX_ERROR_MESSAGE_LENGTH) {
    return `${sanitized.slice(0, MAX_ERROR_MESSAGE_LENGTH)}...`;
  }

  return sanitized;
}

async function withRetry<T extends ErrorResponse>(operation: () => PromiseLike<T>): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === MAX_RETRIES) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 120));
    }
  }

  throw lastError;
}

async function insertLog(
  supabase: SupabaseClient,
  params: PersistParams
): Promise<{ logId: string | null }> {
  const logId = randomUUID();
  const redactedPayload = redactSensitive(params.request.payload);

  const { error } = await withRetry(() =>
    supabase.from("agent_command_logs").insert({
      id: logId,
      actor_user_id: params.request.actor.userId,
      actor_source: params.request.actor.source,
      action: params.request.action,
      payload_json: redactedPayload,
      result_ok: params.result.ok,
      warnings: params.result.warnings ?? []
    })
  );

  if (error) {
    throw new Error(`agent_command_logs insert failed: ${error.message}`);
  }

  return { logId };
}

async function persistDomainEvent(
  supabase: SupabaseClient,
  params: PersistParams,
  logId: string | null
): Promise<void> {
  const aggregateType = params.request.action.split(".")[0] ?? "agent";
  const aggregateIdCandidate = params.request.payload.projectId;
  const aggregateId = typeof aggregateIdCandidate === "string" ? aggregateIdCandidate : randomUUID();
  const redactedPayload = redactSensitive(params.request.payload);
  const redactedResult = redactSensitive(params.result);

  const { error } = await withRetry(() =>
    supabase.from("domain_events").insert({
      id: randomUUID(),
      aggregate_type: aggregateType,
      aggregate_id: aggregateId,
      event_type: params.request.action,
      event_payload: {
        logId,
        payload: redactedPayload,
        result: redactedResult
      }
    })
  );

  if (error) {
    throw new Error(`domain_events insert failed: ${error.message}`);
  }
}

async function persistProjectCreate(supabase: SupabaseClient, params: PersistParams) {
  if (!params.result.ok) return;

  const { payload, actor } = params.request;
  const requiredCommitmentLevel = Number(payload.requiredCommitmentLevel);
  if (!Number.isFinite(requiredCommitmentLevel)) return;

  const { error } = await withRetry(() =>
    supabase.from("projects").insert({
      id: randomUUID(),
      owner_id: actor.userId,
      title: typeof payload.title === "string" ? payload.title : "Untitled project",
      description: typeof payload.description === "string" ? payload.description : "",
      category: typeof payload.category === "string" ? payload.category : null,
      budget_yen: typeof payload.budgetYen === "number" ? payload.budgetYen : null,
      deadline: typeof payload.deadline === "string" ? payload.deadline : null,
      required_skills: Array.isArray(payload.requiredSkills)
        ? payload.requiredSkills.filter((item): item is string => typeof item === "string")
        : [],
      required_commitment_level: requiredCommitmentLevel,
      status: "open"
    })
  );

  if (error) {
    throw new Error(`projects insert failed: ${error.message}`);
  }
}

async function persistApplicationCreate(supabase: SupabaseClient, params: PersistParams) {
  if (!params.result.ok) return;

  const { payload, actor } = params.request;
  const projectId = typeof payload.projectId === "string" ? payload.projectId : null;
  const commitmentLevel = typeof payload.commitmentLevel === "number" ? payload.commitmentLevel : null;
  const availableDaysPerWeek = typeof payload.availableDaysPerWeek === "number" ? payload.availableDaysPerWeek : null;
  const availableHoursPerDay = typeof payload.availableHoursPerDay === "number" ? payload.availableHoursPerDay : null;
  const availableHoursPerWeek =
    typeof payload.availableHoursPerWeek === "number"
      ? payload.availableHoursPerWeek
      : availableDaysPerWeek && availableHoursPerDay
        ? availableDaysPerWeek * availableHoursPerDay
        : null;

  if (!projectId || !commitmentLevel) return;

  const { error } = await withRetry(() =>
    supabase.from("applications").insert({
      id: randomUUID(),
      project_id: projectId,
      applicant_id: actor.userId,
      message: typeof payload.message === "string" ? payload.message : null,
      commitment_level: commitmentLevel,
      available_days_per_week: availableDaysPerWeek,
      available_hours_per_day: availableHoursPerDay,
      available_hours_per_week: availableHoursPerWeek,
      status: "pending"
    })
  );

  if (error) {
    throw new Error(`applications insert failed: ${error.message}`);
  }
}

async function persistTaskCreate(supabase: SupabaseClient, params: PersistParams) {
  if (!params.result.ok) return;

  const { payload } = params.request;
  const projectId = typeof payload.projectId === "string" ? payload.projectId : null;
  const title = typeof payload.title === "string" ? payload.title : null;

  if (!projectId || !title) return;

  const { error } = await withRetry(() =>
    supabase.from("tasks").insert({
      id: randomUUID(),
      project_id: projectId,
      assignee_id: typeof payload.assigneeId === "string" ? payload.assigneeId : null,
      title,
      description: typeof payload.description === "string" ? payload.description : null,
      status: "todo",
      due_date: typeof payload.dueDate === "string" ? payload.dueDate : null
    })
  );

  if (error) {
    throw new Error(`tasks insert failed: ${error.message}`);
  }
}

async function persistAdviceStart(supabase: SupabaseClient, params: PersistParams) {
  if (!params.result.ok) return;

  const { payload, actor } = params.request;
  const type = payload.type;
  if (type !== "ai" && type !== "human") return;

  const sessionId = randomUUID();
  const amount = typeof payload.priceYen === "number" ? payload.priceYen : type === "ai" ? 300 : 3000;
  const fee = Math.floor(amount * 0.2);

  const { error: sessionError } = await withRetry(() =>
    supabase.from("advice_sessions").insert({
      id: sessionId,
      project_id: typeof payload.projectId === "string" ? payload.projectId : null,
      requester_id: actor.userId,
      advisor_id: typeof payload.advisorId === "string" ? payload.advisorId : null,
      type,
      title: typeof payload.title === "string" ? payload.title : "Advice request",
      prompt_context: typeof payload.promptContext === "string" ? payload.promptContext : "",
      commitment_level_snapshot:
        typeof payload.commitmentLevelSnapshot === "number" ? payload.commitmentLevelSnapshot : null,
      price_yen: amount,
      status: "awaiting_payment"
    })
  );

  if (sessionError) {
    throw new Error(`advice_sessions insert failed: ${sessionError.message}`);
  }

  const { error: paymentError } = await withRetry(() =>
    supabase.from("advice_payments").insert({
      id: randomUUID(),
      session_id: sessionId,
      amount_yen: amount,
      fee_yen: fee,
      payout_yen: amount - fee,
      payment_status: "pending",
      provider: "stripe"
    })
  );

  if (paymentError) {
    throw new Error(`advice_payments insert failed: ${paymentError.message}`);
  }
}

async function recordPersistenceFailure(
  supabase: SupabaseClient,
  params: PersistParams,
  error: unknown
): Promise<void> {
  const message = sanitizeErrorMessage(error instanceof Error ? error.message : "Unknown persistence error");
  const redactedPayload = redactSensitive(params.request.payload);
  const redactedResult = redactSensitive(params.result);

  try {
    await supabase.from("agent_persistence_failures").insert({
      id: randomUUID(),
      action: params.request.action,
      actor_user_id: params.request.actor.userId,
      payload_json: redactedPayload,
      result_json: redactedResult,
      error_message: message
    });
  } catch {
    console.error("Failed to persist agent failure", message);
  }
}

export async function persistAgentExecution(params: PersistParams): Promise<void> {
  const supabase = maybeGetServerSupabaseClient();
  if (!supabase) return;

  try {
    const { logId } = await insertLog(supabase, params);
    await persistDomainEvent(supabase, params, logId);

    switch (params.request.action) {
      case "project.create":
        await persistProjectCreate(supabase, params);
        return;
      case "application.create":
        await persistApplicationCreate(supabase, params);
        return;
      case "task.create":
        await persistTaskCreate(supabase, params);
        return;
      case "advice.start":
        await persistAdviceStart(supabase, params);
        return;
      default:
        return;
    }
  } catch (error) {
    await recordPersistenceFailure(supabase, params, error);
  }
}
