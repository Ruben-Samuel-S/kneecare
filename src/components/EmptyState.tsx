import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  /** Buttons or links. */
  children?: ReactNode;
  className?: string;
  /** Heading level for the title (default h2). */
  as?: 'h2' | 'h3';
}

/** Designed "nothing here yet" state: icon, title, one line of help, next action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
  className,
  as: Heading = 'h2',
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-6 py-10 text-center',
        className,
      )}
    >
      <span className="grid size-14 place-items-center rounded-full bg-accent/12 text-info-ink ring-8 ring-accent/5">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <Heading className="text-base font-semibold">{title}</Heading>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
