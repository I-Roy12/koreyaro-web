"use client";

type LoadStateCardProps = {
  mode: "loading" | "error";
  message: string;
  onRetry: () => void;
};

export function LoadStateCard({ mode, message, onRetry }: LoadStateCardProps) {
  const messageClassName = mode === "error" ? "text-sm font-medium text-coral" : "text-sm text-ink/70";

  return (
    <section className="rounded-2xl bg-white p-6 shadow-card">
      <p className={messageClassName}>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="tap-target tap-feedback mt-3 rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold text-ink"
      >
        再取得
      </button>
    </section>
  );
}
