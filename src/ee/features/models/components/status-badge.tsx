import { cn } from '@/lib/utils';

const SUCCESS = [
  'ready',
  'running',
  'healthy',
  'active',
  'succeeded',
  'online',
];
const WARNING = ['pending', 'starting', 'queued', 'degraded', 'unknown'];
const DANGER = ['failed', 'error', 'unhealthy', 'stopped'];

export function ModelsStatusBadge({ value }: { value: unknown }) {
  const raw = String(value ?? '').trim();
  const status = raw.toLowerCase();
  const tone = SUCCESS.includes(status)
    ? 'success'
    : WARNING.includes(status)
      ? 'warning'
      : DANGER.includes(status)
        ? 'danger'
        : 'neutral';
  return (
    <span
      className={cn(
        'inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-xs',
        tone === 'success' &&
          'border-state-success/30 bg-state-success/10 text-state-success',
        tone === 'warning' &&
          'border-state-warning/30 bg-state-warning/10 text-state-warning',
        tone === 'danger' &&
          'border-state-error/30 bg-state-error/10 text-state-error',
        tone === 'neutral' &&
          'border-border-button bg-bg-card text-text-secondary',
      )}
      title={raw || '-'}
    >
      {raw || '-'}
    </span>
  );
}
