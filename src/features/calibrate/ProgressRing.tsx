import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const R = 52;
const C = 2 * Math.PI * R;

/** Circular progress (0–1) with content in the middle; exposed as a progressbar. */
export function ProgressRing({
  value,
  label,
  children,
  tone = 'accent',
  className,
}: {
  value: number;
  label: string;
  children?: ReactNode;
  tone?: 'accent' | 'success' | 'danger';
  className?: string;
}) {
  const v = Math.min(1, Math.max(0, value));
  const stroke =
    tone === 'success' ? 'var(--success)' : tone === 'danger' ? 'var(--danger)' : 'var(--accent)';
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn('relative grid size-40 place-items-center', className)}
    >
      <svg
        viewBox="0 0 120 120"
        className="absolute inset-0 size-full -rotate-90"
        aria-hidden="true"
      >
        <circle cx={60} cy={60} r={R} fill="none" stroke="var(--muted)" strokeWidth={10} />
        <circle
          cx={60}
          cy={60}
          r={R}
          fill="none"
          stroke={stroke}
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={`${(C * v).toFixed(2)} ${C.toFixed(2)}`}
          className="transition-[stroke-dasharray] duration-100 ease-linear motion-reduce:transition-none"
        />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}
