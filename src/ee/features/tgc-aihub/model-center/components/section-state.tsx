import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LucideLoader2 } from 'lucide-react';
import type { ReactNode } from 'react';

export function ModelCenterSectionState({
  kind,
  title,
  description,
  action,
  className,
}: {
  kind: 'loading' | 'empty' | 'error' | 'disabled' | 'restricted';
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed border-border-button bg-bg-card/40 px-6 py-10 text-center',
        kind === 'error' && 'border-state-error/30 bg-state-error/5',
        kind === 'disabled' && 'border-state-warning/30 bg-state-warning/5',
        kind === 'restricted' &&
          'border-border-button bg-bg-card/70 text-text-secondary',
        className,
      )}
      data-state={kind}
    >
      {kind === 'loading' ? (
        <LucideLoader2 className="mb-3 size-5 animate-spin text-text-secondary" />
      ) : null}
      <p className="text-sm font-medium text-text-primary">{title}</p>
      {description ? (
        <p className="mt-1 max-w-xl text-sm text-text-secondary">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ModelCenterRetryAction({
  label,
  onClick,
}: {
  label: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      {label}
    </Button>
  );
}
