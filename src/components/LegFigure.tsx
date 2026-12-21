import { memo, useImperativeHandle, useRef, type Ref } from 'react';
import { sideLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { HIP, SHANK, THIGH } from './legGeometry';

export interface LegFigureHandle {
  update: (thighDeg: number | null, kneeDeg: number | null) => void;
}

export interface LegFigureProps {
  thighDeg?: number | null;
  kneeDeg?: number | null;
  side?: 'L' | 'R' | null;
  ref?: Ref<LegFigureHandle>;
  className?: string;
}

function LegFigureBase({ thighDeg = 0, kneeDeg = 0, side, ref, className }: LegFigureProps) {
  const thighRef = useRef<SVGGElement>(null);
  const shankRef = useRef<SVGGElement>(null);

  const transforms = (thigh: number, knee: number) => ({
    thigh: `rotate(${(-thigh).toFixed(1)} ${HIP.x} ${HIP.y})`,
    shank: `rotate(${knee.toFixed(1)} ${HIP.x} ${HIP.y + THIGH})`,
  });

  useImperativeHandle(ref, () => ({
    update: (thigh, knee) => {
      const tr = transforms(thigh ?? 0, knee ?? 0);
      thighRef.current?.setAttribute('transform', tr.thigh);
      shankRef.current?.setAttribute('transform', tr.shank);
    },
  }));

  const tr = transforms(thighDeg ?? 0, kneeDeg ?? 0);
  const kneeY = HIP.y + THIGH;

  return (
    <figure className={cn('flex flex-col items-center gap-1', className)}>
      <svg
        viewBox="0 0 180 200"
        className="h-full max-h-56 min-h-0 w-auto overflow-visible"
        aria-hidden="true"
      >
        {/* ground */}
        <line
          x1={10}
          y1={192}
          x2={170}
          y2={192}
          stroke="var(--border)"
          strokeWidth={2}
          strokeLinecap="round"
        />
        <g ref={thighRef} transform={tr.thigh}>
          {/* thigh */}
          <rect
            x={HIP.x - 11}
            y={HIP.y}
            width={22}
            height={THIGH}
            rx={11}
            fill="var(--secondary)"
            stroke="var(--primary)"
            strokeOpacity={0.5}
            strokeWidth={1.5}
          />
          {/* brace thigh cuff */}
          <rect
            x={HIP.x - 13}
            y={HIP.y + 34}
            width={26}
            height={9}
            rx={4}
            fill="var(--primary)"
            className="dark:fill-sidebar-foreground"
          />
          <g ref={shankRef} transform={tr.shank}>
            {/* shank + foot */}
            <rect
              x={HIP.x - 9}
              y={kneeY}
              width={18}
              height={SHANK}
              rx={9}
              fill="var(--secondary)"
              stroke="var(--primary)"
              strokeOpacity={0.5}
              strokeWidth={1.5}
            />
            <path
              d={`M ${HIP.x - 8} ${kneeY + SHANK - 4} h 34 a 6 6 0 0 1 0 12 h -34 z`}
              fill="var(--secondary)"
              stroke="var(--primary)"
              strokeOpacity={0.5}
              strokeWidth={1.5}
            />
            {/* brace shank cuff */}
            <rect
              x={HIP.x - 11}
              y={kneeY + 30}
              width={22}
              height={9}
              rx={4}
              fill="var(--primary)"
              className="dark:fill-sidebar-foreground"
            />
          </g>
          {/* hinge */}
          <circle
            cx={HIP.x}
            cy={kneeY}
            r={10}
            fill="var(--card)"
            stroke="var(--primary)"
            strokeWidth={3}
            className="dark:stroke-sidebar-foreground"
          />
          <circle cx={HIP.x} cy={kneeY} r={4} fill="var(--accent)" />
        </g>
        <circle cx={HIP.x} cy={HIP.y} r={6} fill="var(--muted-foreground)" />
      </svg>
      {side && (
        <figcaption className="text-xs font-medium text-muted-foreground">
          {sideLabel(side)}
        </figcaption>
      )}
    </figure>
  );
}

/** Two-segment thigh/shank drawing that bends with the live angles (plan 3.4). */
export const LegFigure = memo(LegFigureBase);
