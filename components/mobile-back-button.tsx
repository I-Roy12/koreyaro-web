"use client";

import { useRouter } from "next/navigation";

type MobileBackButtonProps = {
  fallbackHref: string;
  label?: string;
  className?: string;
};

export function MobileBackButton({ fallbackHref, label = "戻る", className = "" }: MobileBackButtonProps) {
  const router = useRouter();

  function handleClick() {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`tap-target tap-feedback inline-flex items-center rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink ${className}`}
      aria-label={label}
    >
      ← {label}
    </button>
  );
}
