import { getPaymentReadiness } from "@/lib/payments/readiness";
import { getLegalReadiness } from "@/lib/legal/readiness";

export type LaunchReadinessItem = {
  id: string;
  label: string;
  ready: boolean;
  required: boolean;
  hint: string;
};

export type LaunchReadinessSection = {
  id: string;
  label: string;
  ready: boolean;
  items: LaunchReadinessItem[];
};

export type LaunchReadiness = {
  mode: string;
  ready: boolean;
  requiredTotal: number;
  requiredCompleted: number;
  requiredRemaining: number;
  sections: LaunchReadinessSection[];
};

function isEnvConfigured(key: string): boolean {
  const value = process.env[key];
  return typeof value === "string" && value.trim().length > 0;
}

export function getLaunchReadiness(): LaunchReadiness {
  const mode = process.env.NODE_ENV ?? "development";
  const isProduction = mode === "production";
  const payment = getPaymentReadiness();
  const legal = getLegalReadiness(mode);

  const paymentItems: LaunchReadinessItem[] = [
    {
      id: "payment-stripe-secret",
      label: "STRIPE_SECRET_KEY",
      ready: !payment.missing.includes("STRIPE_SECRET_KEY"),
      required: true,
      hint: "Stripe Checkoutセッション生成に必須です。"
    },
    {
      id: "payment-webhook-secret",
      label: "STRIPE_WEBHOOK_SECRET",
      ready: !payment.missing.includes("STRIPE_WEBHOOK_SECRET"),
      required: true,
      hint: "Webhook署名検証に必須です。"
    },
    {
      id: "payment-app-url",
      label: "NEXT_PUBLIC_APP_URL (or APP_BASE_URL)",
      ready: !payment.missing.includes("NEXT_PUBLIC_APP_URL"),
      required: true,
      hint: "決済成功/キャンセル時の戻り先URL生成に必要です。"
    },
    {
      id: "payment-app-url-valid",
      label: "決済URLの形式",
      ready: payment.appUrlIssue === null,
      required: true,
      hint: payment.appUrlIssue ? `URL状態: ${payment.appUrlIssue}` : "URL形式は問題ありません。"
    }
  ];

  if (isProduction) {
    paymentItems.push({
      id: "payment-app-url-https",
      label: "本番URLがHTTPS",
      ready: typeof payment.appUrlValue === "string" && payment.appUrlValue.startsWith("https://"),
      required: true,
      hint: "本番環境では https:// のURLを設定してください。"
    });
  }

  const authItems: LaunchReadinessItem[] = [
    {
      id: "auth-session-secret",
      label: "SESSION_SECRET",
      ready: isEnvConfigured("SESSION_SECRET"),
      required: true,
      hint: "セッション署名の秘密鍵です。必ず本番専用値を設定してください。"
    }
  ];

  const dataItems: LaunchReadinessItem[] = [
    {
      id: "data-supabase-url",
      label: "NEXT_PUBLIC_SUPABASE_URL",
      ready: isEnvConfigured("NEXT_PUBLIC_SUPABASE_URL"),
      required: true,
      hint: "Supabase接続先URLです。"
    },
    {
      id: "data-supabase-anon-key",
      label: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ready: isEnvConfigured("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
      required: true,
      hint: "クライアントアクセス用キーです。"
    },
    {
      id: "data-supabase-service-role",
      label: "SUPABASE_SERVICE_ROLE_KEY",
      ready: isEnvConfigured("SUPABASE_SERVICE_ROLE_KEY"),
      required: true,
      hint: "サーバー側の管理操作に必要です。"
    }
  ];

  const legalItems: LaunchReadinessItem[] = [
    {
      id: "legal-terms-url",
      label: "利用規約リンク",
      ready: legal.termsUrlValid,
      required: true,
      hint: legal.termsUrlIssue ? `URL状態: ${legal.termsUrlIssue}` : legal.termsUrl
    },
    {
      id: "legal-privacy-url",
      label: "プライバシーポリシーリンク",
      ready: legal.privacyUrlValid,
      required: true,
      hint: legal.privacyUrlIssue ? `URL状態: ${legal.privacyUrlIssue}` : legal.privacyUrl
    },
    {
      id: "legal-support-email",
      label: "問い合わせ先メール (SUPPORT_EMAIL)",
      ready: legal.supportEmailValid,
      required: isProduction,
      hint: legal.supportEmailValid
        ? `${legal.supportEmail}`
        : "サポート窓口メールを `SUPPORT_EMAIL` に設定してください。"
    },
    {
      id: "legal-business-name",
      label: "事業者名 (BUSINESS_NAME)",
      ready: legal.businessNameValid,
      required: isProduction,
      hint: legal.businessNameValid ? `${legal.businessName}` : "特商法表示用の事業者名を `BUSINESS_NAME` に設定してください。"
    },
    {
      id: "legal-operator-name",
      label: "運営責任者 (BUSINESS_OPERATOR_NAME)",
      ready: legal.operatorNameValid,
      required: isProduction,
      hint: legal.operatorNameValid
        ? `${legal.operatorName}`
        : "特商法表示用の運営責任者名を `BUSINESS_OPERATOR_NAME` に設定してください。"
    },
    {
      id: "legal-business-address",
      label: "所在地 (BUSINESS_ADDRESS)",
      ready: legal.addressValid,
      required: isProduction,
      hint: legal.addressValid ? `${legal.address}` : "特商法表示用の所在地を `BUSINESS_ADDRESS` に設定してください。"
    }
  ];

  const sections: LaunchReadinessSection[] = [
    {
      id: "payments",
      label: "決済",
      ready: paymentItems.every((item) => !item.required || item.ready),
      items: paymentItems
    },
    {
      id: "auth",
      label: "認証",
      ready: authItems.every((item) => !item.required || item.ready),
      items: authItems
    },
    {
      id: "data",
      label: "データ",
      ready: dataItems.every((item) => !item.required || item.ready),
      items: dataItems
    },
    {
      id: "legal",
      label: "法務",
      ready: legalItems.every((item) => !item.required || item.ready),
      items: legalItems
    }
  ];

  const requiredItems = sections.flatMap((section) => section.items).filter((item) => item.required);
  const requiredCompleted = requiredItems.filter((item) => item.ready).length;
  const requiredTotal = requiredItems.length;

  return {
    mode,
    ready: requiredCompleted === requiredTotal,
    requiredTotal,
    requiredCompleted,
    requiredRemaining: requiredTotal - requiredCompleted,
    sections
  };
}
