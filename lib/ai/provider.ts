import { createOpenAiProvider } from "@/lib/ai/openai";
import { AiProviderError } from "@/lib/ai/types";
import type { AiProvider } from "@/lib/ai/types";

let cachedProvider: AiProvider | null = null;

function resolveProviderName(): string {
  return (process.env.AI_PROVIDER ?? "openai").trim().toLowerCase();
}

export function getAiProvider(): AiProvider {
  if (cachedProvider) return cachedProvider;

  const providerName = resolveProviderName();
  if (providerName === "openai") {
    cachedProvider = createOpenAiProvider();
    return cachedProvider;
  }

  throw new AiProviderError("CONFIG_ERROR", `Unsupported AI provider: ${providerName}`);
}
