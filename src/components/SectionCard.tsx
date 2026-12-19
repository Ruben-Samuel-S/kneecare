import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SectionCardProps {
  title?: string;
  description?: ReactNode;
  /** Right side of the card header (filters, buttons). */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Remove body padding (tables that run edge to edge). */
  flush?: boolean;
}

/** White card with an optional h2 header, used for every block on a page. */
export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
  flush,
}: SectionCardProps) {
  return (
    <section
      className={cn(
        'print-avoid-break flex flex-col rounded-card border bg-card text-card-foreground shadow-soft',
        className,
      )}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5">
          <div>
            {title && <h2 className="text-base font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn('flex-1', flush ? 'pt-4' : 'p-5')}>{children}</div>
    </section>
  );
}
