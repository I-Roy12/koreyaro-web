import Link from "next/link";
import { MobileBackButton } from "@/components/mobile-back-button";

export default function LegalIndexPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-5">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <MobileBackButton fallbackHref="/" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">法務情報</h2>
        <p className="mt-2 text-sm text-ink/70">サービス利用に関するポリシーを掲載しています。</p>

        <div className="mt-5 space-y-2">
          <Link href="/legal/terms" className="tap-target tap-feedback inline-flex items-center text-sm font-semibold text-mint">
            利用規約
          </Link>
          <br />
          <Link href="/legal/privacy" className="tap-target tap-feedback inline-flex items-center text-sm font-semibold text-mint">
            プライバシーポリシー
          </Link>
          <br />
          <Link href="/legal/commercial" className="tap-target tap-feedback inline-flex items-center text-sm font-semibold text-mint">
            特定商取引法に基づく表示
          </Link>
        </div>
      </section>
    </main>
  );
}
