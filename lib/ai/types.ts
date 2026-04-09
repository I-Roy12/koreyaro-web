export type AiMessageRole = "system" | "user" | "assistant";

export type AiMessage = {
  role: AiMessageRole;
  content: string;
};

export type GenerateTextParams = {
  messages: AiMessage[];
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
};

export type GenerateTextResult = {
  provider: string;
  model: string;
  text: string;
};

export type AiProviderErrorCode = "CONFIG_ERROR" | "TIMEOUT" | "UPSTREAM_ERROR" | "INVALID_RESPONSE";

export class AiProviderError extends Error {
  readonly code: AiProviderErrorCode;
  readonly status?: number;

  constructor(code: AiProviderErrorCode, message: string, options?: { status?: number; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.name = "AiProviderError";
    this.code = code;
    this.status = options?.status;
  }
}

export interface AiProvider {
  readonly name: string;
  generateText(params: GenerateTextParams): Promise<GenerateTextResult>;
}
