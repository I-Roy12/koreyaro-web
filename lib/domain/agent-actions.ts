export type AgentActionType =
  | "project.search"
  | "project.create"
  | "application.create"
  | "advice.start"
  | "task.create";

export type AgentActor = {
  userId: string;
  deviceId?: string;
  source: "web" | "mobile" | "assistant" | "external_ai_device";
};

export type AgentActionRequest = {
  action: AgentActionType;
  actor: AgentActor;
  payload: Record<string, unknown>;
};

export type AgentActionResult = {
  ok: boolean;
  action: AgentActionType;
  message: string;
  data?: Record<string, unknown>;
  warnings?: string[];
};

const HIGH_COMMITMENT = 8;
const MAX_TEXT = 3000;
const MAX_SHORT_TEXT = 240;
const MAX_QUERY_LENGTH = 200;

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function validateCommitmentLevel(payload: Record<string, unknown>, key: string): string | null {
  const value = asNumber(payload[key]);
  if (value === null || value < 1 || value > 10) {
    return `${key} must be between 1 and 10`;
  }
  return null;
}

function validateOptionalText(payload: Record<string, unknown>, key: string, maxLength: number): string | null {
  const value = payload[key];
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    return `${key} must be a string`;
  }

  if (value.length > maxLength) {
    return `${key} exceeds max length ${maxLength}`;
  }

  return null;
}

export function executeAgentAction(request: AgentActionRequest): AgentActionResult {
  switch (request.action) {
    case "project.search": {
      const query = asString(request.payload.query) ?? "";
      if (query.length > MAX_QUERY_LENGTH) {
        return {
          ok: false,
          action: request.action,
          message: `query exceeds max length ${MAX_QUERY_LENGTH}`
        };
      }

      return {
        ok: true,
        action: request.action,
        message: "Search request accepted",
        data: {
          query,
          hint: "Connect this action to /api/projects with filters"
        }
      };
    }

    case "project.create": {
      const error = validateCommitmentLevel(request.payload, "requiredCommitmentLevel");
      if (error) {
        return { ok: false, action: request.action, message: error };
      }
      const titleError = validateOptionalText(request.payload, "title", MAX_SHORT_TEXT);
      if (titleError) return { ok: false, action: request.action, message: titleError };

      const descriptionError = validateOptionalText(request.payload, "description", MAX_TEXT);
      if (descriptionError) return { ok: false, action: request.action, message: descriptionError };

      const level = Number(request.payload.requiredCommitmentLevel);
      const warnings =
        level >= HIGH_COMMITMENT
          ? ["This is a high-responsibility project. Advice session is recommended before kickoff."]
          : [];

      return {
        ok: true,
        action: request.action,
        message: "Project draft accepted",
        warnings,
        data: {
          requiredCommitmentLevel: level,
          next: "Persist to projects table"
        }
      };
    }

    case "application.create": {
      const error = validateCommitmentLevel(request.payload, "commitmentLevel");
      if (error) {
        return { ok: false, action: request.action, message: error };
      }
      const messageError = validateOptionalText(request.payload, "message", MAX_TEXT);
      if (messageError) return { ok: false, action: request.action, message: messageError };

      const applicantLevel = Number(request.payload.commitmentLevel);
      const requiredLevel = asNumber(request.payload.requiredCommitmentLevel);

      const warnings: string[] = [];
      if (requiredLevel !== null && applicantLevel < requiredLevel) {
        warnings.push("Applicant commitment is lower than project requirement.");
      }

      return {
        ok: true,
        action: request.action,
        message: "Application draft accepted",
        warnings,
        data: {
          commitmentLevel: applicantLevel,
          next: "Persist to applications table"
        }
      };
    }

    case "advice.start": {
      const type = request.payload.type;
      if (type !== "ai" && type !== "human") {
        return {
          ok: false,
          action: request.action,
          message: "type must be either ai or human"
        };
      }
      const titleError = validateOptionalText(request.payload, "title", MAX_SHORT_TEXT);
      if (titleError) return { ok: false, action: request.action, message: titleError };

      const contextError = validateOptionalText(request.payload, "promptContext", MAX_TEXT);
      if (contextError) return { ok: false, action: request.action, message: contextError };

      return {
        ok: true,
        action: request.action,
        message: "Advice session draft accepted",
        data: {
          type,
          next: "Create advice session and open payment checkout"
        }
      };
    }

    case "task.create": {
      if (typeof request.payload.title !== "string" || request.payload.title.trim().length === 0) {
        return {
          ok: false,
          action: request.action,
          message: "title is required"
        };
      }
      const title = request.payload.title.trim();
      if (title.length > MAX_SHORT_TEXT) {
        return {
          ok: false,
          action: request.action,
          message: `title exceeds max length ${MAX_SHORT_TEXT}`
        };
      }

      const descriptionError = validateOptionalText(request.payload, "description", MAX_TEXT);
      if (descriptionError) return { ok: false, action: request.action, message: descriptionError };

      return {
        ok: true,
        action: request.action,
        message: "Task draft accepted",
        data: {
          title,
          next: "Persist to tasks table"
        }
      };
    }

    default: {
      return {
        ok: false,
        action: request.action,
        message: "Unsupported action"
      };
    }
  }
}

export const AGENT_CAPABILITIES = {
  protocolVersion: "2026-03-01",
  app: "koreyaro",
  description: "Execution platform for collaborative projects with commitment and advice market",
  auth: {
    supported: ["api_key", "hmac"],
    hmac:
      "x-agent-timestamp + x-agent-nonce + rawBody signed as v1=sha256(secret, `${timestamp}.${body}`)"
  },
  limits: {
    requestsPerMinutePerClient: 30
  },
  policies: {
    highCommitmentConfirmation: "project.create with requiredCommitmentLevel >= 8 requires confirmation token"
  },
  actions: [
    {
      name: "project.search",
      description: "Search projects with commitment/budget/deadline filters"
    },
    {
      name: "project.create",
      description: "Create project draft with required commitment level"
    },
    {
      name: "application.create",
      description: "Apply to a project with commitment declaration"
    },
    {
      name: "advice.start",
      description: "Start paid AI or expert advice session"
    },
    {
      name: "task.create",
      description: "Create project execution task"
    }
  ]
} as const;
