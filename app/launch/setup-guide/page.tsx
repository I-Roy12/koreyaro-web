import Link from "next/link";
import { MobileBackButton } from "@/components/mobile-back-button";
import { CopyTextButton } from "@/components/copy-text-button";
import { buildLaunchEnvTemplate, type LaunchEnvTemplatePreset } from "@/lib/launch/env-template";

type EnvItem = {
  key: string;
  required: boolean;
  description: string;
  example: string;
};

const AUTH_ENV_ITEMS: EnvItem[] = [
  {
    key: "SESSION_SECRET",
    required: true,
    description: "セッション署名に使う秘密鍵（本番は十分に長いランダム文字列）",
    example: "SESSION_SECRET=replace-with-long-random-secret"
  }
];

const DATA_ENV_ITEMS: EnvItem[] = [
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    required: true,
    description: "SupabaseプロジェクトURL",
    example: "NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co"
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    required: true,
    description: "クライアント公開用キー",
    example: "NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ..."
  },
  {
    key: "SUPABASE_SERVICE_ROLE_KEY",
    required: true,
    description: "サーバー管理用キー（公開しない）",
    example: "SUPABASE_SERVICE_ROLE_KEY=eyJ..."
  }
];

const LEGAL_ENV_ITEMS: EnvItem[] = [
  {
    key: "SUPPORT_EMAIL",
    required: true,
    description: "公開する問い合わせ先メールアドレス",
    example: "SUPPORT_EMAIL=support@your-domain.example"
  },
  {
    key: "BUSINESS_NAME",
    required: true,
    description: "特商法表示に載せる事業者名",
    example: "BUSINESS_NAME=コレやろ運営"
  },
  {
    key: "BUSINESS_OPERATOR_NAME",
    required: true,
    description: "特商法表示に載せる運営責任者名",
    example: "BUSINESS_OPERATOR_NAME=運営責任者名"
  },
  {
    key: "BUSINESS_ADDRESS",
    required: true,
    description: "特商法表示に載せる所在地",
    example: "BUSINESS_ADDRESS=東京都〇〇区..."
  }
];

function EnvSection({
  id,
  title,
  items
}: {
  id: string;
  title: string;
  items: EnvItem[];
}) {
  const envBlock = items.map((item) => item.example).join("\n");

  return (
    <section id={id} className="rounded-xl border border-ink/15 p-4 scroll-mt-24">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">{title}</h3>
        <CopyTextButton value={envBlock} label="まとめてコピー" doneLabel="コピー済み" />
      </div>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.key} className="rounded-lg bg-paper px-3 py-2">
            <p className="text-sm font-semibold text-ink">
              {item.key} {item.required ? "(必須)" : "(任意)"}
            </p>
            <p className="mt-1 text-xs text-ink/70">{item.description}</p>
            <div className="mt-1 flex items-start justify-between gap-2 rounded-md bg-white px-2 py-1">
              <p className="break-all pr-2 font-mono text-xs text-ink/80">{item.example}</p>
              <CopyTextButton
                value={item.example}
                className="tap-target tap-feedback inline-flex shrink-0 rounded-full bg-ink px-2 py-1 text-[11px] font-semibold text-paper"
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function resolvePreset(value: string | string[] | undefined): LaunchEnvTemplatePreset {
  if (Array.isArray(value)) {
    return resolvePreset(value[0]);
  }
  if (value === "development") {
    return "development";
  }
  return "production";
}

type LaunchSetupGuidePageProps = {
  searchParams?: Promise<{ preset?: string | string[] }>;
};

export default async function LaunchSetupGuidePage({ searchParams }: LaunchSetupGuidePageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const preset = resolvePreset(resolvedSearchParams.preset);
  const launchEnvTemplate = buildLaunchEnvTemplate(preset);
  const presetLabel = preset === "development" ? "開発用" : "本番用";

  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <MobileBackButton fallbackHref="/launch/readiness" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">認証 / データ / 公開情報設定ガイド</h2>
        <p className="mt-2 text-sm text-ink/70">
          ローンチ準備チェックの未達項目を解消するための環境変数設定手順です。
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <a href="#auth" className="tap-target tap-feedback inline-flex rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper">
            認証設定
          </a>
          <a href="#data" className="tap-target tap-feedback inline-flex rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper">
            データ設定
          </a>
          <a href="#legal" className="tap-target tap-feedback inline-flex rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper">
            公開情報
          </a>
        </div>

        <div className="mt-5 space-y-4">
          <EnvSection id="auth" title="認証設定" items={AUTH_ENV_ITEMS} />
          <EnvSection id="data" title="データ設定" items={DATA_ENV_ITEMS} />
          <EnvSection id="legal" title="公開情報設定" items={LEGAL_ENV_ITEMS} />
        </div>

        <section className="mt-4 rounded-xl border border-ink/15 p-4">
          <h3 className="text-base font-semibold text-ink">反映手順</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink/80">
            <li>`.env.local` に上記値を設定</li>
            <li>開発サーバーを再起動</li>
            <li>ローンチ準備チェックで再読み込み</li>
          </ol>
        </section>

        <section className="mt-4 rounded-xl border border-ink/15 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-ink">`.env.local` ひな形（{presetLabel}）</h3>
            <CopyTextButton value={launchEnvTemplate} label="ひな形コピー" doneLabel="コピー済み" />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href="/launch/setup-guide?preset=production"
              className={`tap-target tap-feedback inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                preset === "production" ? "bg-ink text-paper" : "bg-ink/10 text-ink"
              }`}
            >
              本番用
            </Link>
            <Link
              href="/launch/setup-guide?preset=development"
              className={`tap-target tap-feedback inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                preset === "development" ? "bg-ink text-paper" : "bg-ink/10 text-ink"
              }`}
            >
              開発用
            </Link>
          </div>
          <p className="mt-2 text-xs text-ink/70">
            まずこのひな形を `.env.local` に貼り付けて、各値を実際の環境値に置き換えてください。
          </p>
          <pre className="mt-2 overflow-x-auto rounded-md bg-paper p-3 text-xs text-ink/80">
            <code>{launchEnvTemplate}</code>
          </pre>
        </section>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/launch/readiness"
            className="tap-target tap-feedback inline-flex rounded-full bg-mint px-4 py-2 text-sm font-semibold text-paper"
          >
            ローンチ準備チェックへ戻る
          </Link>
          <Link
            href="/payments/setup"
            className="tap-target tap-feedback inline-flex rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
          >
            決済設定チェックへ
          </Link>
        </div>
      </section>
    </main>
  );
}
