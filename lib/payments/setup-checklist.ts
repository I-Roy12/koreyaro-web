export type PaymentReadinessLike = {
  missing?: string[];
  mode?: string;
  appUrlIssue?: string | null;
  appUrlValue?: string | null;
  redacted?: boolean;
};

export type PaymentSetupChecklistItem = {
  id: string;
  label: string;
  ready: boolean;
  required: boolean;
  hint: string;
};

export type PaymentSetupChecklistSummary = {
  items: PaymentSetupChecklistItem[];
  totalRequired: number;
  completedRequired: number;
  remainingRequired: number;
};

const LOCAL_OR_WILDCARD_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "::"]);

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

function isReachableOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return !LOCAL_OR_WILDCARD_HOSTS.has(normalizeHostname(parsed.hostname));
  } catch {
    return false;
  }
}

function createSummary(items: PaymentSetupChecklistItem[]): PaymentSetupChecklistSummary {
  const requiredItems = items.filter((item) => item.required);
  const completedRequired = requiredItems.filter((item) => item.ready).length;
  const totalRequired = requiredItems.length;
  return {
    items,
    totalRequired,
    completedRequired,
    remainingRequired: totalRequired - completedRequired
  };
}

export function buildPaymentSetupChecklist(
  readiness: PaymentReadinessLike | null,
  accessOrigin: string | null
): PaymentSetupChecklistSummary {
  if (!readiness) {
    return createSummary([
      {
        id: "readiness-fetch",
        label: "決済設定状態の取得",
        ready: false,
        required: true,
        hint: "APIから設定状態を取得できませんでした。再読み込みしてください。"
      }
    ]);
  }

  if (readiness.redacted) {
    return createSummary([
      {
        id: "auth-required",
        label: "設定詳細の表示",
        ready: false,
        required: true,
        hint: "本番環境では未ログイン時に詳細が保護されます。ログイン後に再確認してください。"
      }
    ]);
  }

  const missing = new Set(Array.isArray(readiness.missing) ? readiness.missing : []);
  const mode = readiness.mode ?? "development";
  const appUrlValue = typeof readiness.appUrlValue === "string" ? readiness.appUrlValue : null;
  const appUrlIssue = readiness.appUrlIssue ?? null;
  const appUrlHttps = !!appUrlValue && appUrlValue.startsWith("https://");

  const items: PaymentSetupChecklistItem[] = [
    {
      id: "stripe-secret",
      label: "STRIPE_SECRET_KEY",
      ready: !missing.has("STRIPE_SECRET_KEY"),
      required: true,
      hint: "Checkoutセッション作成に必須です。"
    },
    {
      id: "stripe-webhook-secret",
      label: "STRIPE_WEBHOOK_SECRET",
      ready: !missing.has("STRIPE_WEBHOOK_SECRET"),
      required: true,
      hint: "Webhook署名検証に必須です。"
    },
    {
      id: "app-url-configured",
      label: "NEXT_PUBLIC_APP_URL (or APP_BASE_URL)",
      ready: !missing.has("NEXT_PUBLIC_APP_URL"),
      required: true,
      hint: "Stripeの成功/キャンセル戻り先URL生成に使います。"
    },
    {
      id: "app-url-valid",
      label: "アプリURL形式",
      ready: appUrlIssue === null,
      required: true,
      hint: appUrlIssue ? `現在の判定: ${appUrlIssue}` : "URL形式は問題ありません。"
    }
  ];

  if (mode === "production") {
    items.push({
      id: "app-url-https-production",
      label: "本番URLがHTTPS",
      ready: appUrlHttps,
      required: true,
      hint: "本番では https:// のURLを設定してください。"
    });
  }

  items.push({
    id: "mobile-origin-reachable",
    label: "実機確認URL (任意)",
    ready: isReachableOrigin(accessOrigin),
    required: false,
    hint: "スマホ実機確認時は localhost / 0.0.0.0 ではなく PCのLAN IP URLを使ってください。"
  });

  return createSummary(items);
}
