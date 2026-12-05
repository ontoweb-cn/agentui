import { cn } from '@/lib/utils';
import {
  LucideCircleAlert,
  LucideCircleOff,
  LucideInbox,
  LucideLoader2,
  LucideShieldX,
} from 'lucide-react';

export function ModelsSectionState({
  kind,
  title,
  description,
  action,
}: {
  kind: 'loading' | 'empty' | 'error' | 'disabled' | 'restricted';
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  const Icon =
    kind === 'loading'
      ? LucideLoader2
      : kind === 'empty'
        ? LucideInbox
        : kind === 'restricted'
          ? LucideShieldX
          : kind === 'disabled'
            ? LucideCircleOff
            : LucideCircleAlert;
  return (
    <div
      className={cn(
        'flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-button px-6 py-10 text-center',
        kind === 'error' && 'border-state-error/30 bg-state-error/5',
        kind === 'disabled' && 'bg-bg-card/30',
      )}
      data-state={kind}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      <Icon
        className={cn(
          'size-5 text-text-secondary',
          kind === 'loading' && 'animate-spin',
          kind === 'error' && 'text-state-error',
        )}
      />
      <h3 className="text-sm font-medium text-text-primary">{title}</h3>
      {description ? (
        <p className="max-w-xl text-xs leading-5 text-text-secondary">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
