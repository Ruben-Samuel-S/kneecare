import { z } from 'zod';
import { CUE_MODE, TARGET_LIMITS, type Targets } from '@/core/protocol';

const L = TARGET_LIMITS;

/** Therapist targets (plan 3.2), the same ranges the brace accepts. */
export const targetsSchema = z.object({
  swingMinDeg: z
    .number()
    .min(L.swingMinDeg.min, `Swing target must be ${L.swingMinDeg.min}° or more`)
    .max(L.swingMinDeg.max, `Swing target must be ${L.swingMinDeg.max}° or less`),
  hyperLimitDeg: z
    .number()
    .min(L.hyperLimitDeg.min, `Hyperextension limit must be ${L.hyperLimitDeg.min}° or more`)
    .max(L.hyperLimitDeg.max, `Hyperextension limit must be ${L.hyperLimitDeg.max}° or less`),
  cueMode: z.union([
    z.literal(CUE_MODE.OFF),
    z.literal(CUE_MODE.VIBRATION),
    z.literal(CUE_MODE.AUDIO),
    z.literal(CUE_MODE.BOTH),
  ]),
  intensity: z
    .number()
    .int()
    .min(L.intensity.min, `Intensity must be ${L.intensity.min} to ${L.intensity.max}`)
    .max(L.intensity.max, `Intensity must be ${L.intensity.min} to ${L.intensity.max}`),
}) satisfies z.ZodType<Targets>;

/**
 * Patient codes such as P-001: letters, digits and hyphens, no spaces. Codes keep names out
 * of the app (plan 7: patients are stored by code, never by name).
 */
export const PATIENT_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,15}$/;

export const patientInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      PATIENT_CODE_RE,
      'Use a code such as P-001: 2 to 16 letters, digits or hyphens, no spaces or names',
    ),
  side: z.enum(['L', 'R']),
  notes: z.string().trim().max(500, 'Notes can be up to 500 characters'),
  targets: targetsSchema,
});

export type PatientInput = z.input<typeof patientInputSchema>;
export type PatientData = z.output<typeof patientInputSchema>;

// --- Backup file (Settings → Export / Import) -------------------------------------------

export const BACKUP_FORMAT = 'kneecare-backup';
export const BACKUP_VERSION = 1;

const id = z.number().int().positive();

const backupPatient = z.object({
  id,
  code: z.string().trim().toUpperCase().regex(PATIENT_CODE_RE),
  side: z.enum(['L', 'R']),
  notes: z.string(),
  targets: targetsSchema,
  createdAt: z.number(),
});

// Records carry many analysis fields; the ones the app relies on are checked, the rest kept.
const backupSession = z.looseObject({
  id,
  patientId: id.nullable(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  source: z.enum(['ble', 'demo', 'replay']),
  targetsUsed: targetsSchema,
  notes: z.string(),
});

const backupStride = z.looseObject({
  id,
  sessionId: id,
  idx: z.number().int().nonnegative(),
  tStart: z.number(),
  tEnd: z.number(),
  peakSwingDeg: z.number(),
});

const backupChunk = z.object({
  id,
  sessionId: id,
  idx: z.number().int().nonnegative(),
  tStart: z.number(),
  tEnd: z.number(),
  count: z.number().int().nonnegative(),
  /** Base64 of the raw packets. */
  data: z.string(),
});

const backupValidationRun = z.looseObject({ id, sessionId: id, createdAt: z.number() });

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT, { error: 'This is not a KNEECARE backup file' }),
  version: z.literal(BACKUP_VERSION, { error: 'This backup comes from a newer app version' }),
  exportedAt: z.number(),
  patients: z.array(backupPatient),
  sessions: z.array(backupSession),
  strides: z.array(backupStride),
  sampleChunks: z.array(backupChunk),
  validationRuns: z.array(backupValidationRun),
});

export type BackupFile = z.infer<typeof backupSchema>;
