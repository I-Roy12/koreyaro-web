type NonceEntry = {
  usedAt: number;
  expiresAt: number;
};

const nonceStore = new Map<string, NonceEntry>();
const NONCE_TTL_MS = 10 * 60_000;

function cleanup(now: number) {
  for (const [key, value] of nonceStore.entries()) {
    if (value.expiresAt <= now) {
      nonceStore.delete(key);
    }
  }
}

export function consumeAgentNonce(input: {
  clientId: string;
  nonce: string;
}): { ok: true } | { ok: false; message: string } {
  const now = Date.now();
  cleanup(now);

  const key = `${input.clientId}:${input.nonce}`;
  if (nonceStore.has(key)) {
    return {
      ok: false,
      message: "Nonce already used"
    };
  }

  nonceStore.set(key, {
    usedAt: now,
    expiresAt: now + NONCE_TTL_MS
  });

  return { ok: true };
}
