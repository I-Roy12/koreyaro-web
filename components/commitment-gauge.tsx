type CommitmentGaugeProps = {
  value: number;
};

export function commitmentLabel(value: number): string {
  if (value <= 3) return "軽め";
  if (value <= 7) return "中ぐらい";
  return "重め";
}

export function CommitmentGauge({ value }: CommitmentGaugeProps) {
  const percentage = Math.max(0, Math.min(10, value)) * 10;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink/80">責任レベル {value}/10</span>
        <span className="rounded-full bg-ink/10 px-2 py-0.5 text-ink">{commitmentLabel(value)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ink/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-mint via-amber to-coral"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
