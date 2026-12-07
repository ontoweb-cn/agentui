import type { ModelDashboardSnapshot } from '../../api';
import { summaryCardValues } from './overview-utils';

export function OverviewSummaryCards({
  snapshot,
  label,
}: {
  snapshot?: ModelDashboardSnapshot;
  label: (key: string) => string;
}) {
  return (
    <section
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"
      data-testid="model-overview-summary"
    >
      {summaryCardValues(snapshot).map((card) => (
        <article
          key={card.key}
          className="min-h-28 rounded-lg border border-border-button bg-bg-base px-5 py-4"
          data-testid={card.testId}
        >
          <p className="text-sm text-text-secondary">{label(card.labelKey)}</p>
          <strong className="mt-4 block text-3xl font-normal text-text-primary">
            {card.value ?? '-'}
          </strong>
        </article>
      ))}
    </section>
  );
}
