import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { AuthNav } from "@/components/auth-nav";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "コレやろ！",
  description: "やりたいことを募集して、仲間と遂行するマッチングアプリ"
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <head>
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/tailwind.generated.css" />
      </head>
      <body className="min-h-screen font-[var(--font-body)] text-ink">
        <div className="page-shell mx-auto max-w-7xl">
          <header className="relative mb-2 overflow-hidden rounded-[1.6rem] border border-white/80 bg-white/78 px-3 py-2 shadow-[0_16px_36px_rgba(23,23,23,0.11)] backdrop-blur-md sm:mb-3 sm:px-5 sm:py-4">
            <div className="pointer-events-none absolute -right-14 -top-16 h-40 w-40 rounded-full bg-coral/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 -left-16 h-44 w-44 rounded-full bg-mint/20 blur-3xl" />
            <div className="relative flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="inline-flex items-center rounded-full border border-coral/35 bg-coral/10 px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-coral sm:text-xs">
                  Make It Together
                </p>
                <h1 className="mt-0.5 font-[var(--font-heading)] text-2xl font-bold tracking-tight sm:mt-1 sm:text-3xl">コレやろ！</h1>
                <p className="mt-0.5 text-[11px] font-medium text-ink/70 sm:mt-1 sm:text-sm">募集から実行まで、仲間と一緒に前進する</p>
              </div>
              <div className="shrink-0 pt-1 sm:hidden">
                <AuthNav compact />
              </div>
            </div>
            <nav className="mt-3 hidden flex-wrap items-center justify-end gap-2 rounded-2xl border border-ink/10 bg-white/70 p-2 text-sm backdrop-blur sm:flex sm:flex-nowrap">
              <Link
                href="/"
                className="tap-target tap-feedback inline-flex items-center rounded-full border border-ink/10 bg-ink px-4 py-2 font-medium text-paper shadow-[0_8px_18px_rgba(23,23,23,0.2)]"
              >
                ホーム
              </Link>
              <Link
                href="/projects/new"
                className="tap-target tap-feedback inline-flex items-center rounded-full border border-mint/40 bg-mint px-4 py-2 font-medium text-paper shadow-[0_8px_18px_rgba(27,153,139,0.25)]"
              >
                募集作成
              </Link>
              <AuthNav />
            </nav>
          </header>
          {children}
          <footer className="mb-10 mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink/60 sm:mb-6">
            <Link href="/legal/terms" className="tap-target tap-feedback font-medium text-ink/70 hover:text-ink">
              利用規約
            </Link>
            <Link href="/legal/privacy" className="tap-target tap-feedback font-medium text-ink/70 hover:text-ink">
              プライバシーポリシー
            </Link>
            <Link href="/legal/commercial" className="tap-target tap-feedback font-medium text-ink/70 hover:text-ink">
              特商法表示
            </Link>
            <Link href="/safety" className="tap-target tap-feedback font-medium text-ink/70 hover:text-ink">
              セーフティ
            </Link>
            <Link href="/launch/readiness" className="tap-target tap-feedback font-medium text-ink/70 hover:text-ink">
              ローンチチェック
            </Link>
          </footer>
        </div>
        <MobileBottomNav />
      </body>
    </html>
  );
}
