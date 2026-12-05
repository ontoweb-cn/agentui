import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { ModelDashboardSnapshot } from '../../api';
import {
  LOAD_SERIES,
  buildLoadChartData,
  formatChartTime,
  resolveLoadYMax,
} from './overview-utils';

export function SystemLoadChart({
  snapshot,
  title,
  label,
}: {
  snapshot: ModelDashboardSnapshot;
  title: string;
  label: (key: string) => string;
}) {
  const data = buildLoadChartData(snapshot.systemLoad.history);
  const yMax = resolveLoadYMax(data);

  return (
    <section className="min-w-0 rounded-lg border border-border-button bg-bg-base p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-base font-medium text-text-primary">{title}</h4>
        <div className="flex flex-wrap gap-4">
          {LOAD_SERIES.map((series) => (
            <span
              key={series.key}
              className="inline-flex items-center gap-1.5 text-xs text-text-secondary"
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: series.color }}
              />
              {label(series.labelKey)}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 h-[300px] min-w-0" data-testid="system-load-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 12, bottom: 4, left: -12 }}
          >
            <CartesianGrid
              strokeDasharray="4 4"
              stroke="var(--chart-grid)"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={formatChartTime}
              tick={{ fill: 'var(--chart-axis-text)', fontSize: 11 }}
              minTickGap={36}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, yMax]}
              tickFormatter={(value) => `${value}%`}
              tick={{ fill: 'var(--chart-axis-text)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              labelFormatter={(value) => formatChartTime(Number(value))}
              formatter={(value, name) => {
                const series = LOAD_SERIES.find(
                  (item) => item.key === name,
                );
                return [
                  `${Number(value).toFixed(1)}%`,
                  series ? label(series.labelKey) : String(name),
                ];
              }}
              contentStyle={{
                background: 'var(--chart-tooltip-bg)',
                border: '1px solid var(--chart-tooltip-border)',
                borderRadius: 8,
                color: 'var(--chart-tooltip-text)',
                fontSize: 12,
              }}
            />
            {LOAD_SERIES.map((series) => (
              <Line
                key={series.key}
                type="monotone"
                dataKey={series.key}
                stroke={series.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3 }}
                isAnimationActive={false}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
