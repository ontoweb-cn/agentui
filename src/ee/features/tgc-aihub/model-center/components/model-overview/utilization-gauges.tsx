import type { DashboardLoadKey, ModelDashboardSnapshot } from '../../api';
import { formatPercent } from './overview-utils';

const GAUGES: Array<{
  key: DashboardLoadKey;
  labelKey: string;
}> = [
  {
    key: 'gpu',
    labelKey: 'tgcAihub.modelCenter.management.overview.gauges.gpu',
  },
  {
    key: 'vram',
    labelKey: 'tgcAihub.modelCenter.management.overview.gauges.vram',
  },
  {
    key: 'cpu',
    labelKey: 'tgcAihub.modelCenter.management.overview.gauges.cpu',
  },
  {
    key: 'ram',
    labelKey: 'tgcAihub.modelCenter.management.overview.gauges.ram',
  },
];

function UtilizationGauge({
  value,
  title,
}: {
  value: number;
  title: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <article className="min-w-0" data-testid={`utilization-${title}`}>
      <h5 className="text-center text-sm text-text-secondary">{title}</h5>
      <svg
        viewBox="0 0 200 116"
        role="img"
        aria-label={`${title}: ${formatPercent(clamped)}`}
        className="mt-2 h-auto w-full"
      >
        <path
          d="M 24 100 A 76 76 0 0 1 176 100"
          fill="none"
          stroke="var(--chart-track)"
          strokeWidth="16"
          strokeLinecap="round"
          pathLength="100"
        />
        <path
          d="M 24 100 A 76 76 0 0 1 176 100"
          fill="none"
          stroke="var(--chart-gpu)"
          strokeWidth="16"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray={`${clamped} 100`}
        />
        <text
          x="24"
          y="114"
          textAnchor="middle"
          fill="var(--chart-axis-text)"
          fontSize="10"
        >
          0
        </text>
        <text
          x="176"
          y="114"
          textAnchor="middle"
          fill="var(--chart-axis-text)"
          fontSize="10"
        >
          100
        </text>
        <text
          x="100"
          y="92"
          textAnchor="middle"
          fill="var(--chart-accent-text)"
          fontSize="20"
          fontWeight="500"
        >
          {formatPercent(clamped)}
        </text>
      </svg>
    </article>
  );
}

export function UtilizationGauges({
  snapshot,
  label,
}: {
  snapshot: ModelDashboardSnapshot;
  label: (key: string) => string;
}) {
  return (
    <section className="rounded-lg border border-border-button bg-bg-base p-4 md:p-5">
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
        {GAUGES.map((gauge) => (
          <UtilizationGauge
            key={gauge.key}
            value={snapshot.systemLoad.current[gauge.key]}
            title={label(gauge.labelKey)}
          />
        ))}
      </div>
    </section>
  );
}
