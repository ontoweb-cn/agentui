import type {
  DashboardLoadKey,
  DashboardSeriesPoint,
  ModelDashboardSnapshot,
  UsageAggregateItem,
} from '../../api';

export const LOAD_SERIES: Array<{
  key: DashboardLoadKey;
  labelKey: string;
  color: string;
}> = [
  {
    key: 'gpu',
    labelKey: 'tgcAihub.modelCenter.management.overview.series.gpu',
    color: 'var(--chart-gpu)',
  },
  {
    key: 'cpu',
    labelKey: 'tgcAihub.modelCenter.management.overview.series.cpu',
    color: 'var(--chart-cpu)',
  },
  {
    key: 'ram',
    labelKey: 'tgcAihub.modelCenter.management.overview.series.ram',
    color: 'var(--chart-ram)',
  },
  {
    key: 'vram',
    labelKey: 'tgcAihub.modelCenter.management.overview.series.vram',
    color: 'var(--chart-vram)',
  },
];

export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
];

function toTimestampMillis(timestamp: number): number {
  return timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp;
}

export interface LoadChartPoint {
  time: number;
  cpu?: number;
  ram?: number;
  gpu?: number;
  vram?: number;
}

export function buildLoadChartData(
  history: Record<DashboardLoadKey, DashboardSeriesPoint[]>,
): LoadChartPoint[] {
  const timestamps = [
    ...new Set(
      LOAD_SERIES.flatMap(({ key }) =>
        history[key].map((point) => point.timestamp),
      ),
    ),
  ].sort((a, b) => a - b);

  return timestamps.map((timestamp) => {
    const row: LoadChartPoint = {
      time: toTimestampMillis(timestamp),
    };
    for (const { key } of LOAD_SERIES) {
      const point = history[key].find(
        (item) => item.timestamp === timestamp,
      );
      if (point) row[key] = point.value;
    }
    return row;
  });
}

export function resolveLoadYMax(data: LoadChartPoint[]): number {
  const max = Math.max(
    0,
    ...data.flatMap((row) =>
      LOAD_SERIES.map(({ key }) => row[key] ?? 0),
    ),
  );
  if (max <= 20) return 20;
  if (max <= 50) return 50;
  return 100;
}

export function compactNumber(value: number): string {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  }
  if (absolute >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (absolute >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(value));
}

export function formatPercent(value: number): string {
  return `${Number.isFinite(value) ? value.toFixed(1) : '0.0'}%`;
}

export function formatChartTime(value: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

export function formatUpdatedAt(value: number): string {
  if (!value) return '-';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

export function buildModelChartData(
  items: UsageAggregateItem[],
  otherLabel: string,
  limit = 6,
): UsageAggregateItem[] {
  if (items.length <= limit) return items;
  const visible = items.slice(0, limit);
  const otherValue = items
    .slice(limit)
    .reduce((total, item) => total + item.value, 0);
  return otherValue > 0
    ? [...visible, { name: otherLabel, value: otherValue }]
    : visible;
}

export function summaryCardValues(snapshot?: ModelDashboardSnapshot) {
  return [
    {
      key: 'clusters',
      labelKey: 'tgcAihub.modelCenter.management.overview.cards.clusters',
      value: snapshot?.resourceCounts.clusterCount,
      testId: 'overview-card-clusters',
    },
    {
      key: 'workers',
      labelKey: 'tgcAihub.modelCenter.management.overview.cards.workers',
      value: snapshot?.resourceCounts.workerCount,
      testId: 'overview-card-workers',
    },
    {
      key: 'gpu',
      labelKey: 'tgcAihub.modelCenter.management.overview.cards.gpu',
      value: snapshot?.resourceCounts.gpuCount,
      testId: 'overview-card-gpu',
    },
    {
      key: 'deployments',
      labelKey: 'tgcAihub.modelCenter.management.overview.cards.deployments',
      value: snapshot?.resourceCounts.modelCount,
      testId: 'overview-card-deployments',
    },
    {
      key: 'replicas',
      labelKey: 'tgcAihub.modelCenter.management.overview.cards.replicas',
      value: snapshot?.resourceCounts.modelInstanceCount,
      testId: 'overview-card-replicas',
    },
  ];
}
