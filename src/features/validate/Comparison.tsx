import {
  Crosshair,
  Download,
  Ruler,
  Save,
  Sigma,
  Target,
  TrendingUp,
  WandSparkles,
} from 'lucide-react';
import { useDeferredValue, useId, useMemo, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { KpiCard } from '@/components/KpiCard';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  DEFAULT_ALIGN_OPTIONS,
  alignByCrossCorrelation,
  braceKneeSeries,
  compareSeries,
  parseManualRows,
  parseReferenceCsv,
  referenceSeries,
  type Alignment,
  type AngleConvention,
  type ManualRow,
  type Series,
  type TimeUnit,
  type ValidationResult,
} from '@/core/analysis';
import type { Sample } from '@/core/protocol';
import { db, saveValidationRun, type ReferenceSource, type SessionRecord } from '@/data';
import { sessionFileStem } from '@/lib/csv';
import { downloadText } from '@/lib/download';
import { formatDateTime, formatNumber } from '@/lib/format';
import { GoniometerTable } from './GoniometerTable';
import { KinoveaImport } from './KinoveaImport';
import { AgreementScatter, ErrorChart, OverlayChart } from './ValidationCharts';
import { EMPTY_ROW, MAX_DRAWN, comparisonCsv, offsetText } from './validateModel';

const RANGES_S = [2, 5, 10, 30, 60] as const;
/** Below this correlation the two curves barely look alike, even at the best offset. */
const WEAK_MATCH = 0.8;
const EMPTY_SERIES: Series = { t: [], y: [] };
const SOURCES: readonly (readonly [ReferenceSource, string])[] = [
  ['kinovea', 'Kinovea CSV'],
  ['goniometer', 'Goniometer'],
];

export interface ComparisonProps {
  session: SessionRecord;
  patientCode: string | null;
  samples: readonly Sample[];
}

/** Steps 2 and 3 of the tool for one session: reference data, alignment, results. */
export function Comparison({ session, patientCode, samples }: ComparisonProps) {
  const uid = useId();
  const [source, setSource] = useState<ReferenceSource>('kinovea');
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [unit, setUnit] = useState<TimeUnit | 'auto'>('auto');
  const [convention, setConvention] = useState<AngleConvention | 'auto'>('auto');
  const [rows, setRows] = useState<ManualRow[]>([EMPTY_ROW, EMPTY_ROW, EMPTY_ROW]);
  const [rangeS, setRangeS] = useState<number>(5);
  /** null = automatic: the best match for a video, no shift for typed readings. */
  const [chosenOffset, setChosenOffset] = useState<number | null>(null);
  const [status, setStatus] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [savedResult, setSavedResult] = useState<ValidationResult | null>(null);

  const brace = useMemo(() => braceKneeSeries(samples), [samples]);
  const csv = useMemo(
    () => (file ? parseReferenceCsv(file.text, unit === 'auto' ? undefined : unit) : null),
    [file, unit],
  );
  const manual = useMemo(() => parseManualRows(rows), [rows]);
  const usedConvention = convention !== 'auto' ? convention : csv?.ok ? csv.convention : 'flexion';

  const reference = useMemo<Series>(() => {
    if (source === 'goniometer') return referenceSeries(manual.points);
    if (!csv?.ok) return EMPTY_SERIES;
    return referenceSeries(csv.points, { convention: usedConvention, fromZero: true });
  }, [source, manual, csv, usedConvention]);

  const auto = useMemo(
    () =>
      reference.t.length
        ? alignByCrossCorrelation(brace, reference, { maxLagMs: rangeS * 1000 })
        : null,
    [brace, reference, rangeS],
  );
  const offset = chosenOffset ?? (source === 'kinovea' ? (auto?.offsetMs ?? 0) : 0);
  const result = useMemo(() => compareSeries(brace, reference, offset), [brace, reference, offset]);
  const drawn = useDeferredValue(result); // the slider stays smooth while the charts catch up

  const markers = useMemo(() => {
    const t0 = samples[0]?.t ?? 0;
    return (session.markers ?? []).map((m) => (m - t0) / 1000);
  }, [session.markers, samples]);

  const total = reference.t.length;
  const limit = rangeS * 1000;
  const saved = savedResult === result;

  /** New reference or range: back to the automatic offset. */
  const reset = () => {
    setChosenOffset(null);
    setStatus(null);
  };
  const move = (ms: number) => {
    if (!Number.isFinite(ms)) return;
    setChosenOffset(Math.round(Math.min(limit, Math.max(-limit, ms))));
    setStatus(null);
  };

  const pickFile = async (f: File) => {
    const text = await f.text();
    setFile({ name: f.name, text });
    setUnit('auto');
    setConvention('auto');
    reset();
  };

  const save = async () => {
    try {
      await saveValidationRun(db, session.id, source, result);
      setSavedResult(result);
      setStatus({ tone: 'success', text: 'Validation run saved on this device' });
    } catch (e) {
      setStatus({ tone: 'danger', text: e instanceof Error ? e.message : String(e) });
    }
  };

  const exportCsv = () =>
    downloadText(
      `${sessionFileStem(patientCode, session.startedAt)}-validation.csv`,
      comparisonCsv(result, {
        session: `${patientCode ?? 'no patient'}, ${formatDateTime(session.startedAt)}, ${session.source}`,
        reference: source === 'kinovea' ? `Kinovea, ${file?.name ?? ''}` : 'goniometer',
      }),
    );

  return (
    <>
      {session.source !== 'ble' && (
        <p className="rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning-ink">
          This session came from {session.source === 'demo' ? 'the demo brace' : 'a replay'}, so the
          numbers show how the tool works, not how accurate the real brace is.
        </p>
      )}

      <SectionCard
        title="2. Reference data"
        actions={
          <div role="group" aria-label="Reference type" className="flex gap-1">
            {SOURCES.map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={source === value ? 'default' : 'outline'}
                aria-pressed={source === value}
                onClick={() => {
                  setSource(value);
                  reset();
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        }
      >
        {source === 'goniometer' ? (
          <GoniometerTable
            rows={rows}
            errors={manual.errors}
            markers={markers}
            onChange={(next) => {
              setRows(next);
              setStatus(null);
            }}
          />
        ) : (
          <KinoveaImport
            fileName={file?.name ?? null}
            csv={csv}
            unit={unit}
            convention={usedConvention}
            conventionDetected={convention === 'auto'}
            onFile={(f) => void pickFile(f)}
            onUnit={(u) => {
              setUnit(u);
              reset();
            }}
            onConvention={(c) => {
              setConvention(c);
              reset();
            }}
          />
        )}
      </SectionCard>

      {total === 0 ? (
        <SectionCard title="3. Align and compare">
          <EmptyState
            icon={TrendingUp}
            title="Waiting for reference data"
            description="The errors, the scatter plot and the error-over-time chart appear here."
          />
        </SectionCard>
      ) : (
        <>
          <SectionCard
            title="3. Align in time"
            description="The brace and the reference have separate clocks. Move the reference until the curves line up."
          >
            <div className="flex flex-col gap-5">
              <div className="grid items-end gap-4 lg:grid-cols-[1fr_auto_auto_auto]">
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${uid}-slider`}>
                    Reference offset <span className="tnum">{offsetText(offset)}</span>
                  </Label>
                  <input
                    id={`${uid}-slider`}
                    type="range"
                    min={-limit}
                    max={limit}
                    step={1}
                    value={offset}
                    aria-valuetext={offsetText(offset)}
                    onChange={(e) => move(Number(e.target.value))}
                    className="h-9 w-full accent-primary dark:accent-accent"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${uid}-ms`}>Offset (ms)</Label>
                  <Input
                    id={`${uid}-ms`}
                    type="number"
                    step={1}
                    min={-limit}
                    max={limit}
                    value={offset}
                    onChange={(e) => move(e.target.valueAsNumber)}
                    className="w-28 tnum"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${uid}-range`}>Search range</Label>
                  <NativeSelect
                    id={`${uid}-range`}
                    value={rangeS}
                    onChange={(e) => {
                      setRangeS(Number(e.target.value));
                      reset();
                    }}
                    className="w-28"
                  >
                    {RANGES_S.map((s) => (
                      <option key={s} value={s}>
                        ± {s} s
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <Button
                  variant="outline"
                  disabled={!auto || offset === auto.offsetMs}
                  onClick={() => auto && move(auto.offsetMs)}
                >
                  <WandSparkles aria-hidden="true" /> Auto-align
                </Button>
              </div>
              <AlignmentNote auto={auto} offset={offset} points={total} />
              <OverlayChart brace={brace} reference={reference} offsetMs={drawn.offsetMs} />
            </div>
          </SectionCard>

          <section aria-label="Results" className="flex flex-col gap-3">
            <ResultCards result={result} />
            <p className="text-sm text-muted-foreground">
              {result.n === 0
                ? 'No reference point falls inside the recording at this offset.'
                : biasText(result.bias)}
              {result.n > 0 &&
                result.n < total &&
                ` ${total - result.n} of ${total} reference points fall outside the recording or in a pause and are left out.`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={save} disabled={result.n === 0 || saved}>
                <Save aria-hidden="true" /> {saved ? 'Saved' : 'Save run'}
              </Button>
              <Button variant="outline" onClick={exportCsv} disabled={result.n === 0}>
                <Download aria-hidden="true" /> Export results CSV
              </Button>
              <div role="status" aria-live="polite">
                {status && <StatusBadge tone={status.tone}>{status.text}</StatusBadge>}
              </div>
            </div>
          </section>

          {drawn.n > 0 && (
            <div className="grid gap-6 xl:grid-cols-2">
              <SectionCard
                title="Brace vs reference"
                description={
                  drawn.n > MAX_DRAWN
                    ? `Some points are not drawn; the numbers use all ${formatNumber(drawn.n)}.`
                    : 'Points on the dashed line agree exactly.'
                }
              >
                <AgreementScatter points={drawn.points} offsetMs={drawn.offsetMs} />
              </SectionCard>
              <SectionCard title="Error over time" description="Brace minus reference, in degrees.">
                <ErrorChart points={drawn.points} offsetMs={drawn.offsetMs} />
              </SectionCard>
            </div>
          )}
        </>
      )}
    </>
  );
}

function biasText(bias: number): string {
  if (Math.abs(bias) < 0.05) return 'Mean error (bias) 0.0°: no constant offset.';
  return `Mean error (bias) ${bias < 0 ? '−' : '+'}${formatNumber(Math.abs(bias), 1)}°: on average the brace reads ${bias < 0 ? 'lower' : 'higher'} than the reference.`;
}

/** How much to trust the automatic alignment. */
function AlignmentNote({
  auto,
  offset,
  points,
}: {
  auto: Alignment | null;
  offset: number;
  points: number;
}) {
  let note: React.ReactNode;
  if (!auto) {
    note = (
      <StatusBadge tone="warning">
        {points < DEFAULT_ALIGN_OPTIONS.minPoints
          ? `Auto-align needs ${DEFAULT_ALIGN_OPTIONS.minPoints} points or more`
          : 'No match in this range: widen the search or set the offset by hand'}
      </StatusBadge>
    );
  } else if (auto.correlation < WEAK_MATCH) {
    note = (
      <StatusBadge tone="warning">
        {`Weak match (r = ${formatNumber(auto.correlation, 2)}): check the session, angle type and search range`}
      </StatusBadge>
    );
  } else if (offset === auto.offsetMs) {
    note = (
      <StatusBadge tone="success">{`Auto-aligned, r = ${formatNumber(auto.correlation, 3)}`}</StatusBadge>
    );
  } else {
    note = (
      <StatusBadge tone="info">{`Best match is ${offsetText(auto.offsetMs)}, r = ${formatNumber(auto.correlation, 3)}`}</StatusBadge>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <div role="status" aria-live="polite">
        {note}
      </div>
      <p className="text-xs text-muted-foreground">
        Strides look alike, so a match can be one stride off. Check that a distinctive movement,
        such as the first bend, lines up.
      </p>
    </div>
  );
}

function ResultCards({ result }: { result: ValidationResult }) {
  const metric = (x: number) => (Number.isFinite(x) ? x : null);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
      <KpiCard
        label="MAE"
        value={metric(result.mae)}
        decimals={1}
        unit="°"
        icon={Target}
        hint="Mean absolute error: how far off the brace is on average"
      />
      <KpiCard
        label="RMSE"
        value={metric(result.rmse)}
        decimals={1}
        unit="°"
        icon={Sigma}
        tone="accent"
        hint="Root mean square error: like MAE, but large errors count more"
      />
      <KpiCard
        label="Max error"
        value={metric(result.maxErr)}
        decimals={1}
        unit="°"
        icon={Ruler}
        tone="warning"
        hint="Largest single difference"
      />
      <KpiCard
        label="Points (n)"
        value={result.n}
        icon={Crosshair}
        tone="success"
        hint="Reference points that fall inside the brace recording"
      />
      <KpiCard
        label="R²"
        value={metric(result.r2)}
        decimals={3}
        icon={TrendingUp}
        hint="Squared correlation. It ignores a constant offset, so read it with the MAE."
      />
    </div>
  );
}
