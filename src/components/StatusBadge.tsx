import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, CheckCircle2, Info, Minus, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE: Record<StatusTone, { className: string; icon: LucideIcon }> = {
  success: { className: 'bg-success/12 text-success-ink ring-success/25', icon: CheckCircle2 },
  warning: { className: 'bg-warning/15 text-warning-ink ring-warning/35', icon: AlertTriangle },
  danger: { className: 'bg-danger/10 text-danger-ink ring-danger/25', icon: XCircle },
  info: { className: 'bg-accent/12 text-info-ink ring-accent/35', icon: Info },
  neutral: { className: 'bg-muted text-muted-foreground ring-border', icon: Minus },
};

export interface StatusBadgeProps {
  tone: StatusTone;
  children: ReactNode;
  /** Override the tone's default icon. Status is always icon + text, never colour alone. */
  icon?: LucideIcon;
  /** Spin the icon (e.g. connecting). */
  spin?: boolean;
  className?: string;
}

export function StatusBadge({ tone, children, icon, spin, className }: StatusBadgeProps) {
  const t = TONE[tone];
  const Icon = icon ?? t.icon;
  return (
    <span
      data-tone={tone}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        t.className,
        className,
      )}
    >
      <Icon className={cn('size-3.5 shrink-0', spin && 'animate-spin')} aria-hidden="true" />
      {children}
    </span>
  );
}
