import { cn } from '@/lib/utils';

/** KNEECARE pulse logo (heartbeat line), as in the UI reference. */
export function PulseLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('text-accent', className)}
      aria-hidden="true"
    >
      <path d="M2 17h6l3-7 4 15 4-19 3 11h8" />
    </svg>
  );
}

export interface BrandMarkProps {
  /** Hide the words (icon-only sidebar rail). */
  compact?: boolean;
  className?: string;
}

/** Logo + "KNEECARE" + tagline. Text colours inherit (used on the navy sidebar). */
export function BrandMark({ compact, className }: BrandMarkProps) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <PulseLogo className="size-8 shrink-0" />
      <div className={cn('leading-tight', compact && 'sr-only')}>
        <p className="text-lg font-extrabold tracking-wide text-white">KNEECARE</p>
        <p className="text-[11px] font-medium text-sidebar-foreground/80">Smart Knee Orthosis</p>
      </div>
    </div>
  );
}
