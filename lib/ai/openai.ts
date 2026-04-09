import { AiProviderError } from "@/lib/ai/types";
import type { AiProvider, GenerateTextParams, GenerateTextResult } from "@/lib/ai/types";

const DEFAULT_MODEL = "gpt-4.1-mini";
const DEFAULT_TIMEOUT_MS = 12_000;
const OPENAI_API_URL = "https://api.openai.com/v1/responses";

type OpenAiErrorPayload = {
  error?: {
    message?: string;
  };
};

function parsePositiveInteger(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeText(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

function extractText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;

  const directText = (payload as { output_text?: unknown }).output_text;
  if (typeof directText === "string" && directText.trim()) {
    return normalizeText(directText);
  }

  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) return null;

  const chunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;

    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string" && text.trim()) {
        chunks.push(normalizeText(text));
      }
    }
  }

  if (chunks.length === 0) return null;
  return chunks.join("\n").trim();
}

function buildInput(messages: GenerateTextParams["messages"]) {
  return messages.map((message) => ({
    role: message.role,
    content: [{ type: "input_text", text: message.content }]
  }));
}

export function createOpenAiProvider(): AiProvider {
  return {
    name: "openai",
    async generateText(params: GenerateTextParams): Promise<GenerateTextResult> {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new AiProviderError("CONFIG_ERROR", "OPENAI_API_KEY is not configured");
      }

      const model = params.model ?? process.env.OPENAI_MODEL ?? DEFAULT_MODEL;
      const timeoutMs = params.timeoutMs ?? parsePositiveInteger(process.env.OPENAI_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetch(OPENAI_API_URL, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model,
            input: buildInput(params.messages),
            temperature: params.temperature,
            max_output_tokens: params.maxOutputTokens
          }),
          signal: controller.signal
        });
      } catch (error) {
        if (controller.signal.aborted) {
          throw new AiProviderError("TIMEOUT", `OpenAI request timed out after ${timeoutMs}ms`, { cause: error });
        }
        throw new AiProviderError("UPSTREAM_ERROR", "Failed to call OpenAI API", { cause: error });
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        let message = `OpenAI request failed with status ${response.status}`;
        try {
          const errorPayload = (await response.json()) as OpenAiErrorPayload;
          if (typeof errorPayload.error?.message === "string" && errorPayload.error.message.trim()) {
            message = errorPayload.error.message;
          }
        } catch {
          // Ignore parsing error and keep generic message.
        }
        throw new AiProviderError("UPSTREAM_ERROR", message, { status: response.status });
      }

      const payload = (await response.json()) as unknown;
      const text = extractText(payload);
      if (!text) {
        throw new AiProviderError("INVALID_RESPONSE", "OpenAI response did not include text output");
      }

      return {
        provider: "openai",
        model,
        text
      };
    }
  };
}
