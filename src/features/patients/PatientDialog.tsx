import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { CUE_MODE, DEFAULT_TARGETS, TARGET_LIMITS, type CueMode } from '@/core/protocol';
import {
  createPatient,
  db,
  suggestPatientCode,
  updatePatient,
  type PatientRecord,
  type PatientResult,
} from '@/data';
import { CUE_LABEL } from '@/lib/format';
import { cn } from '@/lib/utils';

interface FormState {
  code: string;
  side: 'L' | 'R';
  notes: string;
  swingMinDeg: string;
  hyperLimitDeg: string;
  cueMode: CueMode;
  intensity: number;
}

type Errors = Partial<Record<keyof FormState | 'form', string>>;

function initialState(p: PatientRecord | null): FormState {
  const t = p?.targets ?? DEFAULT_TARGETS;
  return {
    code: p?.code ?? '',
    side: p?.side ?? 'L',
    notes: p?.notes ?? '',
    swingMinDeg: String(t.swingMinDeg),
    hyperLimitDeg: String(t.hyperLimitDeg),
    cueMode: t.cueMode,
    intensity: t.intensity,
  };
}

const L = TARGET_LIMITS;

function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="text-xs font-medium text-danger-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface PatientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = new patient. */
  patient: PatientRecord | null;
  onSaved: (patient: PatientRecord, isNew: boolean) => void;
}

/** Create / edit a patient: code, affected side, notes and targets (plan 3.2). */
export function PatientDialog({ open, onOpenChange, patient, onSaved }: PatientDialogProps) {
  const uid = useId();
  const [form, setForm] = useState<FormState>(() => initialState(patient));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  // Fresh form each time the dialog opens; suggest the next free code for a new patient.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the dialog opens
    setForm(initialState(patient));
    setErrors({});
    if (!patient) {
      void suggestPatientCode(db).then((code) => {
        if (alive) setForm((f) => (f.code ? f : { ...f, code }));
      });
    }
    return () => {
      alive = false;
    };
  }, [open, patient]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const swing = Number(form.swingMinDeg);
    const hyper = Number(form.hyperLimitDeg);
    const numErrors: Errors = {};
    if (form.swingMinDeg.trim() === '' || !Number.isFinite(swing))
      numErrors.swingMinDeg = 'Enter a number of degrees';
    if (form.hyperLimitDeg.trim() === '' || !Number.isFinite(hyper))
      numErrors.hyperLimitDeg = 'Enter a number of degrees';
    if (Object.keys(numErrors).length) {
      setErrors(numErrors);
      return;
    }
    const input = {
      code: form.code,
      side: form.side,
      notes: form.notes,
      targets: {
        swingMinDeg: swing,
        hyperLimitDeg: hyper,
        cueMode: form.cueMode,
        intensity: form.intensity,
      },
    };
    setBusy(true);
    let result: PatientResult;
    try {
      result = patient
        ? await updatePatient(db, patient.id, input)
        : await createPatient(db, input);
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : String(err) });
      return;
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    onSaved(result.patient, !patient);
    onOpenChange(false);
  };

  const ids = {
    code: `${uid}-code`,
    notes: `${uid}-notes`,
    swing: `${uid}-swing`,
    hyper: `${uid}-hyper`,
    cue: `${uid}-cue`,
    intensity: `${uid}-intensity`,
  };
  const describe = (id: string) => ({ 'aria-describedby': `${id}-msg` });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{patient ? `Edit ${patient.code}` : 'New patient'}</DialogTitle>
          <DialogDescription>
            Use a code, never a name. Targets are saved with the patient and sent to the brace when
            they are selected.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} noValidate className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={ids.code} label="Patient code" hint="For example P-001" error={errors.code}>
              <Input
                id={ids.code}
                value={form.code}
                onChange={(e) => set('code', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!!errors.code}
                {...describe(ids.code)}
                className="uppercase"
              />
            </Field>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm leading-none font-medium">Affected side</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['L', 'R'] as const).map((side) => (
                  <label
                    key={side}
                    className="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-input border text-sm font-medium has-checked:border-primary has-checked:bg-primary/8 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 dark:has-checked:border-accent dark:has-checked:bg-accent/12"
                  >
                    <input
                      type="radio"
                      name={`${uid}-side`}
                      value={side}
                      checked={form.side === side}
                      onChange={() => set('side', side)}
                      className="size-4 accent-primary"
                    />
                    {side === 'L' ? 'Left' : 'Right'}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <fieldset className="grid gap-4 rounded-card border p-4 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Targets</legend>
            <Field
              id={ids.swing}
              label="Minimum peak swing flexion (°)"
              hint={`${L.swingMinDeg.min} to ${L.swingMinDeg.max}°, default ${L.swingMinDeg.default}°`}
              error={errors.swingMinDeg}
            >
              <Input
                id={ids.swing}
                type="number"
                inputMode="numeric"
                min={L.swingMinDeg.min}
                max={L.swingMinDeg.max}
                step={1}
                value={form.swingMinDeg}
                onChange={(e) => set('swingMinDeg', e.target.value)}
                aria-invalid={!!errors.swingMinDeg}
                {...describe(ids.swing)}
                className="tnum"
              />
            </Field>
            <Field
              id={ids.hyper}
              label="Hyperextension limit (°)"
              hint={`${L.hyperLimitDeg.min} to +${L.hyperLimitDeg.max}°, default ${L.hyperLimitDeg.default}°`}
              error={errors.hyperLimitDeg}
            >
              <Input
                id={ids.hyper}
                type="number"
                inputMode="numeric"
                min={L.hyperLimitDeg.min}
                max={L.hyperLimitDeg.max}
                step={1}
                value={form.hyperLimitDeg}
                onChange={(e) => set('hyperLimitDeg', e.target.value)}
                aria-invalid={!!errors.hyperLimitDeg}
                {...describe(ids.hyper)}
                className="tnum"
              />
            </Field>
            <Field id={ids.cue} label="Cue mode">
              <NativeSelect
                id={ids.cue}
                value={form.cueMode}
                onChange={(e) => set('cueMode', Number(e.target.value) as CueMode)}
              >
                {Object.entries(CUE_LABEL).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id={ids.intensity} label="Cue intensity">
              <NativeSelect
                id={ids.intensity}
                value={form.intensity}
                disabled={form.cueMode === CUE_MODE.OFF}
                onChange={(e) => set('intensity', Number(e.target.value))}
              >
                <option value={1}>1 · Gentle</option>
                <option value={2}>2 · Medium</option>
                <option value={3}>3 · Strong</option>
              </NativeSelect>
            </Field>
          </fieldset>

          <Field
            id={ids.notes}
            label="Notes"
            hint="Clinical notes only: no names, addresses or phone numbers."
            error={errors.notes}
          >
            <Textarea
              id={ids.notes}
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              maxLength={500}
              rows={3}
              aria-invalid={!!errors.notes}
              {...describe(ids.notes)}
            />
          </Field>

          {errors.form && (
            <p role="alert" className="text-sm font-medium text-danger-ink">
              {errors.form}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : patient ? 'Save changes' : 'Add patient'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
