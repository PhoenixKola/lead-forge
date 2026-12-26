import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Button } from './button.tsx';

export function PageHeader({
  title,
  meta,
  actions,
}: {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-5 pb-4 lg:px-8 lg:pt-7">
      <div className="flex items-baseline gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
        {meta && <span className="text-ink-2">{meta}</span>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export const Panel = ({ children, className }: { children: ReactNode; className?: string }) => (
  <section className={clsx('rounded-xl border border-line bg-panel', className)}>{children}</section>
);

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {children && <p className="mt-2 text-ink-2">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const LoadError = ({ error, retry }: { error: Error; retry: () => void }) => (
  <Empty title="This could not be loaded" action={<Button onClick={retry}>Try again</Button>}>
    {error.message}
  </Empty>
);

export const Skeleton = ({ rows = 8, className = 'h-14' }: { rows?: number; className?: string }) => (
  <div className="space-y-px" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, index) => (
      <div
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
        key={index}
        className={clsx('glow rounded-md bg-raised', className)}
        style={{ animationDelay: `${index * 70}ms` }}
      />
    ))}
  </div>
);
