import type { ModelUsageSummary } from '../../api';
import { compactNumber } from './overview-utils';

export function UserTokenRanking({
  summary,
  title,
  emptyLabel,
  unknownLabel,
}: {
  summary?: ModelUsageSummary;
  title: string;
  emptyLabel: string;
  unknownLabel: string;
}) {
  const items = (summary?.userUsage ?? []).slice(0, 10);
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <section className="min-w-0 rounded-lg border border-border-button bg-bg-base p-4 md:p-5">
      <h4 className="text-base font-medium text-text-primary">{title}</h4>
      {items.length === 0 ? (
        <p className="flex min-h-64 items-center justify-center text-sm text-text-secondary">
          {emptyLabel}
        </p>
      ) : (
        <ol className="mt-5 space-y-4" data-testid="user-token-ranking">
          {items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="grid gap-1.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 truncate text-text-primary">
                  {index + 1}.{' '}
                  {item.name === 'unknown' ? unknownLabel : item.name}
                </span>
                <span className="shrink-0 text-text-secondary">
                  {compactNumber(item.value)}
                </span>
              </div>
              <div className="h-5 overflow-hidden rounded-sm bg-bg-card">
                <div
                  className="h-full rounded-sm bg-accent-primary"
                  style={{
                    width: `${Math.max(4, (item.value / max) * 100)}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
