import Link from "next/link";
import { AdviceSessionClient } from "@/components/advice-session-client";
import { requireAdviceSessionRequester } from "@/lib/advice/session-access";
import { getCurrentUser } from "@/lib/auth/session";
import type { AdviceSession } from "@/lib/advice/types";
import { ADVICE_PUBLIC_ENABLED } from "@/lib/features/advice-public";

type AdvicePageProps = {
  params: Promise<{ id: string }>;
};

export default async function AdviceSessionPage({ params }: AdvicePageProps) {
  if (!ADVICE_PUBLIC_ENABLED) {
    return (
      <main className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-card">
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">相談機能は現在準備中です</h2>
        <p className="mt-2 text-sm text-ink/70">公開版では、募集・応募・実行ルームの機能を先にご利用いただけます。</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/projects" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper">
            募集を見る
          </Link>
          <Link href="/" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink">
            ホームへ戻る
          </Link>
        </div>
      </main>
    );
  }

  const { id } = await params;
  let initialSession: AdviceSession | null = null;

  const currentUser = await getCurrentUser();
  if (currentUser) {
    const access = await requireAdviceSessionRequester({ sessionId: id, requesterUserId: currentUser.id });
    if ("session" in access) {
      initialSession = access.session;
    }
  }

  return <AdviceSessionClient sessionId={id} initialSession={initialSession} />;
}
