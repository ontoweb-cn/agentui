import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function ModelCenterPageFrame({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'flex min-h-full min-w-0 flex-col gap-5 p-4 md:p-6',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border-button pb-4">
        <div className="min-w-0">
          <h2 className="text-xl font-medium text-text-primary">{title}</h2>
          {description ? (
            <p className="mt-1 max-w-4xl text-sm text-text-secondary">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}
