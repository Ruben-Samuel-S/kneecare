import { useEffect, type ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Buttons on the right. */
  actions?: ReactNode;
  /** Small line above the title, e.g. a badge. */
  eyebrow?: ReactNode;
}

/** Page title (h1) + description + actions. Also sets the browser tab title. */
export function PageHeader({ title, description, actions, eyebrow }: PageHeaderProps) {
  useEffect(() => {
    document.title = `${title} · KNEECARE`;
  }, [title]);

  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-2xl font-bold tracking-tight text-primary dark:text-foreground">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
