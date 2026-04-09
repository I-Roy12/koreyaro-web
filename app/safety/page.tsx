import Link from "next/link";
import { SafetyCenterClient } from "@/components/safety-center-client";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function SafetyPage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <p className="text-sm font-medium text-coral">ログインが必要です。</p>
        <Link
          href="/login?next=/safety"
          className="tap-target tap-feedback mt-3 inline-flex items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
        >
          ログインへ
        </Link>
      </main>
    );
  }

  return <SafetyCenterClient />;
}
