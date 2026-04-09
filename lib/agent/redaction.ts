const SENSITIVE_KEYS = [
  "authorization",
  "apiKey",
  "secret",
  "signature",
  "token",
  "confirmationToken",
  "password"
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEYS.some((sensitive) => lower.includes(sensitive.toLowerCase()));
}

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item));
  }

  if (!isObject(value)) {
    return value;
  }

  const redacted: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    if (isSensitiveKey(key)) {
      redacted[key] = "[REDACTED]";
      continue;
    }

    redacted[key] = redactSensitive(val);
  }

  return redacted;
}
