'use client';

export function DonutPassFailChart({ passed = 0, failed = 0 }) {
  const total = passed + failed;
  const passPct = total > 0 ? (passed / total) * 100 : 0;
  const size = 148;
  const stroke = 18;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const passDash = (passPct / 100) * circumference;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`Pass rate ${passPct.toFixed(1)}%`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-error/80"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeDasharray={`${passDash} ${circumference}`}
            className="text-success transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-extrabold">{passPct.toFixed(0)}%</span>
          <span className="text-xs text-base-content/60">Pass rate</span>
        </div>
      </div>

      <div className="space-y-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-success inline-block" />
          <span>Passed: <strong>{passed}</strong></span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-error/80 inline-block" />
          <span>Failed: <strong>{failed}</strong></span>
        </div>
      </div>
    </div>
  );
}

export function ScoreDistributionChart({ buckets = [] }) {
  const max = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className="space-y-2.5" role="region" aria-label="Score distribution chart">
      {buckets.map((b) => {
        const widthPct = Math.round((b.count / max) * 100);
        return (
          <div key={b.label} className="grid grid-cols-[64px_1fr_32px] items-center gap-3 text-xs">
            <span className="font-medium text-base-content/80">{b.label}</span>
            <div className="h-3 rounded-full bg-base-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${widthPct}%` }}
              />
            </div>
            <span className="text-right font-semibold">{b.count}</span>
          </div>
        );
      })}
    </div>
  );
}
