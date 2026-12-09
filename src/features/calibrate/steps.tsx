import { CheckCircle2, Circle, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { KneeDial } from '@/components/KneeDial';
import { Button } from '@/components/ui/button';
import {
  BEND_TARGET_DEG,
  STAND_STILL_MS,
  bendCheck,
  sensorCheck,
  stillness,
  zeroCheck,
  type BendCheckResult,
  type ImuCheck,
} from '@/core/analysis';
import type { Channel } from '@/core/buffer';
import { formatNumber } from '@/lib/format';
import { useInterval } from '@/lib/useInterval';
import { cn } from '@/lib/utils';
import { LIVE_BUFFER_CAPACITY, liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { ProgressRing } from './ProgressRing';

/** The wizard polls the ring buffer 10 times a second (no React state per sample). */
const TICK_MS = 100;
/** Sensor check looks at the last 3 s. */
const SENSOR_WINDOW_MS = 3000;
/** After the 3 s hold, wait this long for the brace to apply the zero, then check it. */
const SETTLE_MS = 600;
/** Bend check gives up after this long without reaching the target. */
const BEND_TIMEOUT_MS = 20_000;

type Channels = Partial<Record<Channel, Float64Array>>;

/** Reusable copies of buffer channels for samples with t >= sinceT. */
function useWindow() {
  const bufs = useRef<Channels>({});
  return (sinceT: number, channels: readonly Channel[]) => {
    const b = liveHub.buffer;
    const n = b.size ? b.countSince(sinceT) : 0;
    const out: Channels = {};
    for (const ch of channels) {
      const arr = (bufs.current[ch] ??= new Float64Array(LIVE_BUFFER_CAPACITY));
      b.copyChannel(ch, arr, n);
      out[ch] = arr;
    }
    return { n, ch: out as Record<Channel, Float64Array> };
  };
}

const latestT = () => liveHub.buffer.value('t', -1);

function ErrorText({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-center gap-2 text-sm font-medium text-danger-ink">
      <XCircle className="size-4 shrink-0" aria-hidden="true" /> {children}
    </p>
  );
}

// ── Step 1 ────────────────────────────────────────────────────────────────────────────

function ImuCard({
  name,
  angle,
  check,
  done,
}: {
  name: string;
  angle: number | null;
  check: ImuCheck | null;
  done: boolean;
}) {
  const Icon = check?.error ? XCircle : done ? CheckCircle2 : Circle;
  const text = check?.error ? 'IMU error' : done ? 'Moving' : 'Move the leg';
  return (
    <div
      className={cn(
        'flex flex-1 flex-col gap-2 rounded-card border p-4',
        done && !check?.error && 'border-success/50 bg-success/5',
        check?.error && 'border-danger/50 bg-danger/5',
      )}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{name}</h3>
        <span
          className={cn(
            'flex items-center gap-1.5 text-sm font-medium',
            check?.error ? 'text-danger-ink' : done ? 'text-success-ink' : 'text-muted-foreground',
          )}
        >
          <Icon className="size-4" aria-hidden="true" /> {text}
        </span>
      </div>
      <p className="tnum text-3xl font-bold">
        {angle === null ? '—' : `${formatNumber(angle, 1)}°`}
      </p>
      <p className="tnum text-xs text-muted-foreground">
        Moved {check ? formatNumber(check.rangeDeg, 0) : '0'}° in the last 3 s
      </p>
    </div>
  );
}

/** Step 1: thigh and shank angles both respond (a tick each), no IMU error flag. */
export function SensorStep({ onDone }: { onDone: () => void }) {
  const read = useWindow();
  const [state, setState] = useState<{
    thigh: ImuCheck | null;
    shank: ImuCheck | null;
    angles: [number, number] | null;
  }>({ thigh: null, shank: null, angles: null });
  const [latched, setLatched] = useState({ thigh: false, shank: false });

  useInterval(() => {
    const t = latestT();
    if (!Number.isFinite(t)) return;
    const { n, ch } = read(t - SENSOR_WINDOW_MS, ['thigh', 'shank', 'flags']);
    const r = sensorCheck(ch.thigh, ch.shank, ch.flags, n);
    setState({
      thigh: r.thigh,
      shank: r.shank,
      angles: [liveHub.buffer.value('thigh', -1), liveHub.buffer.value('shank', -1)],
    });
    if ((r.thigh.ok && !latched.thigh) || (r.shank.ok && !latched.shank)) {
      setLatched((l) => ({ thigh: l.thigh || r.thigh.ok, shank: l.shank || r.shank.ok }));
    }
  }, TICK_MS);

  const ok = latched.thigh && latched.shank && !state.thigh?.error && !state.shank?.error;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground">
        Ask the patient to swing the leg or take a few steps. Both angles should change.
      </p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <ImuCard
          name="Thigh IMU"
          angle={state.angles?.[0] ?? null}
          check={state.thigh}
          done={latched.thigh}
        />
        <ImuCard
          name="Shank IMU"
          angle={state.angles?.[1] ?? null}
          check={state.shank}
          done={latched.shank}
        />
      </div>
      <div>
        <Button onClick={onDone} disabled={!ok}>
          Next: stand still
        </Button>
      </div>
    </div>
  );
}

// ── Step 2 ────────────────────────────────────────────────────────────────────────────

type HoldPhase = 'ready' | 'holding' | 'settling' | 'done' | 'fail';

/** Step 2: stand still 3 s with a progress ring; sends CALIBRATE_STANDING, then checks ~0°. */
export function StillStep({ onDone }: { onDone: (zeroDeg: number) => void }) {
  const read = useWindow();
  const [phase, setPhase] = useState<HoldPhase>('ready');
  const [progress, setProgress] = useState(0);
  const [moved, setMoved] = useState(false);
  const [zero, setZero] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const holdStart = useRef(0);
  const settleUntil = useRef(0);

  const begin = async () => {
    setError(null);
    setMoved(false);
    setProgress(0);
    try {
      await liveHub.calibrateStanding();
      holdStart.current = latestT();
      setPhase('holding');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('fail');
    }
  };

  useInterval(
    () => {
      const t = latestT();
      if (!Number.isFinite(t)) return;
      if (phase === 'holding') {
        const { n, ch } = read(holdStart.current, ['gyro']);
        if (!stillness(ch.gyro, n).still) {
          // Moved: the brace's 3 s average is spoilt, so start it again.
          setMoved(true);
          setProgress(0);
          holdStart.current = t;
          liveHub.calibrateStanding().catch((e: unknown) => {
            setError(e instanceof Error ? e.message : String(e));
            setPhase('fail');
          });
          return;
        }
        const p = (t - holdStart.current) / STAND_STILL_MS;
        setProgress(p);
        if (p >= 1) {
          settleUntil.current = t + SETTLE_MS;
          setPhase('settling');
        }
      } else if (phase === 'settling' && t >= settleUntil.current) {
        const { n, ch } = read(t - SETTLE_MS / 2, ['knee']);
        const z = zeroCheck(ch.knee, n);
        setZero(z.meanDeg);
        if (z.ok) {
          setPhase('done');
        } else {
          setError(
            `Standing angle reads ${formatNumber(z.meanDeg, 1)}°, expected about 0°. Check the straps and try again.`,
          );
          setPhase('fail');
        }
      }
    },
    TICK_MS,
    phase === 'holding' || phase === 'settling',
  );

  const remaining = Math.max(0, (1 - progress) * (STAND_STILL_MS / 1000));
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-8">
      <ProgressRing
        value={phase === 'done' || phase === 'settling' ? 1 : progress}
        label="Stand still progress"
        tone={phase === 'done' ? 'success' : phase === 'fail' ? 'danger' : 'accent'}
      >
        {phase === 'done' ? (
          <CheckCircle2 className="mx-auto size-10 text-success-ink" aria-hidden="true" />
        ) : phase === 'settling' ? (
          <Loader2
            className="mx-auto size-8 animate-spin text-muted-foreground"
            aria-hidden="true"
          />
        ) : (
          <>
            <span className="block tnum text-3xl font-bold">{formatNumber(remaining, 1)}</span>
            <span className="text-xs text-muted-foreground">seconds</span>
          </>
        )}
      </ProgressRing>

      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground">
          Stand straight, weight on both legs, and stay still. The brace averages 3 seconds and uses
          it as 0°.
        </p>
        {phase === 'holding' && (
          <p role="status" className="font-medium">
            {moved ? 'Movement detected. Starting again, hold still…' : 'Hold still…'}
          </p>
        )}
        {phase === 'settling' && <p role="status">Setting the zero…</p>}
        {phase === 'done' && zero !== null && (
          <p role="status" className="flex items-center gap-2 font-medium text-success-ink">
            <CheckCircle2 className="size-4" aria-hidden="true" /> Standing zero set: knee reads{' '}
            {formatNumber(zero, 1)}°
          </p>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex gap-2">
          {phase === 'ready' && <Button onClick={() => void begin()}>Start 3 s hold</Button>}
          {phase === 'fail' && (
            <Button onClick={() => void begin()}>
              <RotateCcw aria-hidden="true" /> Try again
            </Button>
          )}
          {phase === 'done' && zero !== null && (
            <>
              <Button onClick={() => onDone(zero)}>Next: bend check</Button>
              <Button variant="outline" onClick={() => void begin()}>
                <RotateCcw aria-hidden="true" /> Redo
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Step 3 ────────────────────────────────────────────────────────────────────────────

/** Step 3: "Bend the knee slowly": the angle must pass 60° smoothly. Pass/fail. */
export function BendStep({ onDone }: { onDone: (peakDeg: number) => void }) {
  const read = useWindow();
  const hyperLimit = useSession((s) => s.targets.hyperLimitDeg);
  const [start, setStart] = useState<{ t: number; at: number } | null>(null);
  const [result, setResult] = useState<BendCheckResult | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [knee, setKnee] = useState<number | null>(null);

  const final = timedOut || result?.state === 'pass' || result?.state === 'fail';

  useInterval(
    () => {
      const t = latestT();
      if (!Number.isFinite(t)) return;
      setKnee(liveHub.buffer.value('knee', -1));
      if (!start) {
        setStart({ t, at: Date.now() });
        return;
      }
      const { n, ch } = read(start.t, ['knee']);
      const r = bendCheck(ch.knee, n);
      setResult(r);
      if (r.state === 'waiting' && Date.now() - start.at > BEND_TIMEOUT_MS) setTimedOut(true);
    },
    TICK_MS,
    !final,
  );

  const retry = () => {
    setStart(null);
    setResult(null);
    setTimedOut(false);
  };

  const peak = result?.peakDeg ?? null;
  const passed = result?.state === 'pass';
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-8">
      <div className="w-64 max-w-full">
        <KneeDial value={knee} swingMinDeg={BEND_TARGET_DEG} hyperLimitDeg={hyperLimit} />
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground">
          Bend the knee slowly. The angle should rise smoothly past {BEND_TARGET_DEG}° (green zone).
        </p>
        <p className="tnum font-medium">
          Peak so far: {peak === null || !Number.isFinite(peak) ? '—' : `${formatNumber(peak, 0)}°`}
        </p>
        {passed && (
          <p role="status" className="flex items-center gap-2 font-medium text-success-ink">
            <CheckCircle2 className="size-4" aria-hidden="true" /> Pass: smooth bend to{' '}
            {formatNumber(peak!, 0)}°
          </p>
        )}
        {result?.state === 'fail' && (
          <ErrorText>{`Fail: the angle jumped ${formatNumber(result.maxJumpDeg, 0)}° between two samples. Check the straps and sensors, then try again.`}</ErrorText>
        )}
        {timedOut && (
          <ErrorText>{`Fail: did not reach ${BEND_TARGET_DEG}° within ${BEND_TIMEOUT_MS / 1000} s.`}</ErrorText>
        )}
        <div className="flex gap-2">
          {passed && <Button onClick={() => onDone(peak!)}>Finish calibration</Button>}
          {final && (
            <Button variant={passed ? 'outline' : 'default'} onClick={retry}>
              <RotateCcw aria-hidden="true" /> {passed ? 'Redo' : 'Try again'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
