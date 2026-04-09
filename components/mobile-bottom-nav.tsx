"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function isHomeActive(pathname: string): boolean {
  if (pathname === "/") return true;
  if (!pathname.startsWith("/projects")) return false;
  return !pathname.startsWith("/projects/new");
}

function isCreateActive(pathname: string): boolean {
  return pathname === "/projects/new";
}

function isMyActive(pathname: string): boolean {
  if (pathname === "/me") return true;
  if (pathname.startsWith("/login")) return true;
  return false;
}

const baseClass =
  "tap-target tap-feedback flex h-full flex-1 items-center justify-center rounded-xl px-2 py-2 text-center text-[13px] font-semibold leading-tight transition";

export function MobileBottomNav() {
  const pathname = usePathname() ?? "/";

  return (
    <nav className="mobile-bottom-nav sm:hidden" aria-label="モバイルナビゲーション">
      <div className="mobile-bottom-nav-inner">
        <Link
          href="/"
          aria-current={isHomeActive(pathname) ? "page" : undefined}
          className={`${baseClass} ${isHomeActive(pathname) ? "bg-paper text-ink" : "text-paper"}`}
        >
          ホーム
        </Link>
        <Link
          href="/projects/new"
          aria-current={isCreateActive(pathname) ? "page" : undefined}
          className={`${baseClass} ${isCreateActive(pathname) ? "bg-mint text-paper" : "bg-mint/80 text-paper"}`}
        >
          募集作成
        </Link>
        <Link
          href="/me"
          aria-current={isMyActive(pathname) ? "page" : undefined}
          className={`${baseClass} ${isMyActive(pathname) ? "bg-paper text-ink" : "text-paper"}`}
        >
          マイページ
        </Link>
      </div>
    </nav>
  );
}
