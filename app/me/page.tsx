import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { ADVICE_PUBLIC_ENABLED } from "@/lib/features/advice-public";

export const dynamic = "force-dynamic";

export default async function MePage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-card">
        <p className="text-sm font-medium text-coral">ログインが必要です。</p>
        <Link
          href="/login?next=/me"
          className="tap-target tap-feedback mt-3 inline-flex items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
        >
          ログインへ
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">マイページ</h2>
        <div className="mt-4 space-y-2 text-sm">
          <p>
            <span className="font-semibold">表示名:</span> {user.name}
          </p>
          <p>
            <span className="font-semibold">メール:</span> {user.email}
          </p>
          <p>
            <span className="font-semibold">登録日:</span> {new Date(user.createdAt).toLocaleString("ja-JP")}
          </p>
        </div>
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-card">
        <h3 className="font-[var(--font-heading)] text-xl font-semibold">ショートカット</h3>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Link href="/projects/new" className="tap-target tap-feedback inline-flex items-center rounded-full bg-mint px-4 py-2 font-semibold text-paper">
            募集を作成
          </Link>
          <Link href="/projects" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink px-4 py-2 font-semibold text-paper">
            募集を探す
          </Link>
          {ADVICE_PUBLIC_ENABLED ? (
            <Link href="/advice/new" className="tap-target tap-feedback inline-flex items-center rounded-full bg-coral px-4 py-2 font-semibold text-paper">
              相談を開始
            </Link>
          ) : null}
          <Link href="/safety" className="tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-4 py-2 font-semibold text-ink">
            セーフティ
          </Link>
        </div>
      </section>
    </main>
  );
}
