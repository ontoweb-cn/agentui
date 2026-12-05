import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

import type { ModelUsageSummary } from '../../api';
import {
  CHART_COLORS,
  buildModelChartData,
  compactNumber,
} from './overview-utils';

export function ModelUsageChart({
  summary,
  title,
  otherLabel,
  unknownLabel,
  emptyLabel,
}: {
  summary?: ModelUsageSummary;
  title: string;
  otherLabel: string;
  unknownLabel: string;
  emptyLabel: string;
}) {
  const data = buildModelChartData(summary?.modelUsage ?? [], otherLabel);
  return (
    <section className="min-w-0 rounded-lg border border-border-button bg-bg-base p-4 md:p-5">
      <h4 className="text-base font-medium text-text-primary">{title}</h4>
      {data.length === 0 ? (
        <p className="flex min-h-64 items-center justify-center text-sm text-text-secondary">
          {emptyLabel}
        </p>
      ) : (
        <div className="mt-3 grid min-w-0 gap-4 lg:grid-cols-[minmax(240px,1fr)_minmax(180px,0.8fr)]">
          <div className="h-[280px] min-w-0" data-testid="model-usage-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={64}
                  outerRadius={104}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {data.map((item, index) => (
                    <Cell
                      key={`${item.name}-${index}`}
                      fill={CHART_COLORS[index % CHART_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => compactNumber(Number(value))}
                  contentStyle={{
                    background: 'var(--chart-tooltip-bg)',
                    border: '1px solid var(--chart-tooltip-border)',
                    borderRadius: 8,
                    color: 'var(--chart-tooltip-text)',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-3 self-center">
            {data.map((item, index) => (
              <li
                key={`${item.name}-legend`}
                className="flex min-w-0 items-center gap-2 text-xs"
              >
                <span
                  className="size-2.5 shrink-0 rounded-sm"
                  style={{
                    backgroundColor:
                      CHART_COLORS[index % CHART_COLORS.length],
                  }}
                />
                <span
                  className="min-w-0 flex-1 truncate text-text-secondary"
                  title={item.name === 'unknown' ? unknownLabel : item.name}
                >
                  {item.name === 'unknown' ? unknownLabel : item.name}
                </span>
                <span className="shrink-0 text-text-primary">
                  {compactNumber(item.value)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
