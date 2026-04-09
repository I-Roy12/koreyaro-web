"use client";

import { useEffect } from "react";

export type FeedbackToastTone = "error" | "success" | "warning";

type FeedbackToastProps = {
  message: string | null;
  tone?: FeedbackToastTone;
  onClose: () => void;
  durationMs?: number;
};

function toneClass(tone: FeedbackToastTone): string {
  if (tone === "success") return "border-mint/40 bg-mint/95 text-paper";
  if (tone === "warning") return "border-amber/50 bg-amber/95 text-ink";
  return "border-coral/40 bg-coral/95 text-paper";
}

export function FeedbackToast({ message, tone = "error", onClose, durationMs = 3800 }: FeedbackToastProps) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, message, onClose]);

  if (!message) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--mobile-bottom-nav-clearance)+0.5rem)] z-50 flex justify-center px-4 sm:bottom-6">
      <div className={`pointer-events-auto w-full max-w-md rounded-2xl border px-4 py-3 shadow-card ${toneClass(tone)}`} role="status" aria-live="polite">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold">{message}</p>
          <button
            type="button"
            onClick={onClose}
            className="tap-target tap-feedback rounded-full px-2 py-1 text-xs font-semibold opacity-90 hover:opacity-100"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
