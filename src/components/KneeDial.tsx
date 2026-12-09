import { memo, useImperativeHandle, useRef, type Ref } from 'react';
import { cn } from '@/lib/utils';
import {
  CX,
  CY,
  DIAL_MAX,
  DIAL_MIN,
  R,
  STROKE,
  arcPath,
  dialFraction,
  dialPoint,
  dialZone,
  type DialZone,
} from './kneeDialGeometry';

const ZONE_LABEL: Record<DialZone, string> = {
  hyper: 'Below hyperextension limit',
  target: 'In swing target',
  normal: '',
  none: 'No data',
};

export interface KneeDialHandle {
  /** Set the shown angle without a React render (called every animation frame). */
  update: (value: number | null) => void;
}

export interface KneeDialProps {
  /** Initial / static value (deg). Live screens call `ref.update()` instead. */
  value?: number | null;
  /** Minimum peak swing flexion target: shaded green from here up. */
  swingMinDeg: number;
  /** Hyperextension limit: shaded amber below it. */
  hyperLimitDeg: number;
  ref?: Ref<KneeDialHandle>;
  className?: string;
}

const TICKS = [-10, 0, 30, 60, 90] as const;

function needleAngle(value: number | null): number {
  return 180 * dialFraction(value ?? DIAL_MIN);
}

function KneeDialBase({ value = null, swingMinDeg, hyperLimitDeg, ref, className }: KneeDialProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const needleRef = useRef<SVGGElement>(null);
  const arcRef = useRef<SVGPathElement>(null);
  const textRef = useRef<SVGTextElement>(null);
  const zoneRef = useRef<SVGTextElement>(null);

  const apply = (v: number | null) => {
    const zone = dialZone(v, swingMinDeg, hyperLimitDeg);
    const shown = zone === 'none' ? '—' : `${Math.round(v!)}°`;
    if (textRef.current && textRef.current.textContent !== shown) {
      textRef.current.textContent = shown;
    }
    if (needleRef.current) {
      needleRef.current.style.transform = `rotate(${needleAngle(v).toFixed(1)}deg)`;
      needleRef.current.style.opacity = zone === 'none' ? '0' : '1';
    }
    if (arcRef.current) {
      arcRef.current.style.strokeDasharray = `${(100 * dialFraction(v ?? DIAL_MIN)).toFixed(2)} 100`;
      arcRef.current.style.opacity = zone === 'none' ? '0' : '1';
    }
    if (svgRef.current) {
      svgRef.current.dataset.zone = zone;
      if (zone !== 'none') svgRef.current.setAttribute('aria-valuenow', String(Math.round(v!)));
      else svgRef.current.removeAttribute('aria-valuenow');
      svgRef.current.setAttribute(
        'aria-valuetext',
        zone === 'none' ? 'No data' : `${shown} ${ZONE_LABEL[zone]}`.trim(),
      );
    }
    if (zoneRef.current) zoneRef.current.textContent = ZONE_LABEL[zone];
  };

  useImperativeHandle(ref, () => ({ update: apply }));

  const zone = dialZone(value, swingMinDeg, hyperLimitDeg);
  const shown = zone === 'none' ? '—' : `${Math.round(value!)}°`;
  const hyperTop = Math.min(Math.max(hyperLimitDeg, DIAL_MIN), DIAL_MAX);
  const swingBottom = Math.min(Math.max(swingMinDeg, DIAL_MIN), DIAL_MAX);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 240 160"
      role="meter"
      aria-label="Knee angle"
      aria-valuemin={DIAL_MIN}
      aria-valuemax={DIAL_MAX}
      aria-valuenow={zone === 'none' ? undefined : Math.round(value!)}
      aria-valuetext={zone === 'none' ? 'No data' : `${shown} ${ZONE_LABEL[zone]}`.trim()}
      data-zone={zone}
      className={cn('group/dial w-full', className)}
    >
      {/* track + zones */}
      <path
        d={arcPath(DIAL_MIN, DIAL_MAX)}
        fill="none"
        stroke="var(--muted)"
        strokeWidth={STROKE}
        strokeLinecap="round"
      />
      {hyperTop > DIAL_MIN && (
        <path
          data-testid="hyper-zone"
          d={arcPath(DIAL_MIN, hyperTop)}
          fill="none"
          stroke="var(--warning)"
          strokeOpacity={0.55}
          strokeWidth={STROKE}
          strokeLinecap="round"
        />
      )}
      {swingBottom < DIAL_MAX && (
        <path
          data-testid="target-zone"
          d={arcPath(swingBottom, DIAL_MAX)}
          fill="none"
          stroke="var(--success)"
          strokeOpacity={0.45}
          strokeWidth={STROKE}
          strokeLinecap="round"
        />
      )}

      {/* ticks */}
      {TICKS.map((t) => {
        const a = dialPoint(t, R - STROKE / 2 - 4);
        const b = dialPoint(t, R - STROKE / 2 - 10);
        const l = dialPoint(t, R - STROKE / 2 - 20);
        return (
          <g key={t} aria-hidden="true">
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="var(--muted-foreground)"
              strokeWidth={1.5}
            />
            <text
              x={l.x}
              y={l.y + 3}
              textAnchor="middle"
              fontSize={9}
              fill="var(--muted-foreground)"
              className="tnum"
            >
              {t}
            </text>
          </g>
        );
      })}

      {/* value arc (dash length = fraction) + knob rotated along the arc; CSS animates both */}
      <path
        ref={arcRef}
        d={arcPath(DIAL_MIN, DIAL_MAX)}
        pathLength={100}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={`${(100 * dialFraction(value ?? DIAL_MIN)).toFixed(2)} 100`}
        style={{ opacity: zone === 'none' ? 0 : 1 }}
        className="transition-[stroke-dasharray] duration-75 ease-linear motion-reduce:transition-none"
        aria-hidden="true"
      />
      <g
        ref={needleRef}
        aria-hidden="true"
        style={{
          transformBox: 'view-box',
          transformOrigin: `${CX}px ${CY}px`,
          transform: `rotate(${needleAngle(value)}deg)`,
          opacity: zone === 'none' ? 0 : 1,
        }}
        className="transition-transform duration-75 ease-linear motion-reduce:transition-none"
      >
        <circle
          cx={CX - R}
          cy={CY}
          r={10}
          fill="var(--accent)"
          stroke="var(--card)"
          strokeWidth={3}
        />
      </g>

      {/* live value */}
      <text
        ref={textRef}
        x={CX}
        y={CY - 16}
        textAnchor="middle"
        fontSize={46}
        fontWeight={700}
        className="fill-foreground tnum group-data-[zone=hyper]/dial:fill-warning-ink group-data-[zone=none]/dial:fill-muted-foreground"
        aria-hidden="true"
      >
        {shown}
      </text>
      <text
        ref={zoneRef}
        x={CX}
        y={CY + 14}
        textAnchor="middle"
        fontSize={10}
        fontWeight={600}
        className="fill-muted-foreground group-data-[zone=hyper]/dial:fill-warning-ink group-data-[zone=target]/dial:fill-success-ink"
        aria-hidden="true"
      >
        {ZONE_LABEL[zone]}
      </text>
    </svg>
  );
}

/**
 * Semicircular knee-angle gauge (plan 3.4): −10° to 100°, swing target shaded green,
 * hyperextension zone amber, big live value in the centre.
 */
export const KneeDial = memo(KneeDialBase);
