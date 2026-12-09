import { Construction } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Marks a part of a screen that a later build step (plan Section 12) wires up, so a
 * placeholder is never mistaken for a broken feature. Removed as each prompt lands.
 */
export function BuildNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground',
        className,
      )}
    >
      <Construction className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}
