import { cn } from '@/lib/utils';

export function ModelsPageFrame({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border-button pb-4">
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
      <div className={cn('min-w-0')}>{children}</div>
    </section>
  );
}
