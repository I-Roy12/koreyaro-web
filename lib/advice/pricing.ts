import type { AdviceType } from "@/lib/advice/types";

export function estimateAdvicePriceYen(input: {
  type: AdviceType;
  priority?: boolean;
  deepMode?: boolean;
}): number {
  const base = input.type === "ai" ? 300 : 3000;
  const deep = input.type === "ai" && input.deepMode ? 200 : 0;
  const subtotal = base + deep;
  return input.priority ? Math.ceil(subtotal * 1.5) : subtotal;
}
