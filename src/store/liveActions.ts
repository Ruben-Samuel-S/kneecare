import { DEFAULT_TARGETS } from '@/core/protocol/commands';
import type { PatientRecord } from '@/data/db';
import { useConnection } from './connection';
import { useSession } from './session';

/**
 * Live actions for screens in the main bundle (Home): they load the live engine (sources,
 * analysis, recorder) on first use, so the first page stays small.
 */
export async function startDemo(): Promise<void> {
  const { liveHub } = await import('./liveHub');
  await liveHub.startDemo();
}

export async function disconnectLive(): Promise<void> {
  const { liveHub } = await import('./liveHub');
  await liveHub.disconnect();
}

/** Pair a brace over Web Bluetooth (call from a click: the chooser needs the gesture). */
export async function connectBrace(): Promise<boolean> {
  const { liveHub } = await import('./liveHub');
  return liveHub.connectBrace();
}

export async function reconnectLive(): Promise<void> {
  const { liveHub } = await import('./liveHub');
  await liveHub.reconnect();
}

/** Load the live engine ahead of time (so a later click starts at once). */
export function preloadLive(): void {
  void import('./liveHub');
}

/**
 * Make `patient` the active patient (null = none). Their targets (or the defaults) go to the
 * session and, when a brace is linked, straight to the brace with SET_TARGETS.
 * Returns true if the targets were sent to a brace.
 */
export async function selectPatient(patient: PatientRecord | null): Promise<boolean> {
  const session = useSession.getState();
  session.setPatient(patient ? { id: patient.id, code: patient.code, side: patient.side } : null);
  const targets = patient?.targets ?? DEFAULT_TARGETS;
  const status = useConnection.getState().status;
  if (status !== 'connected' && status !== 'reconnecting') {
    session.setTargets(targets);
    return false;
  }
  const { liveHub } = await import('./liveHub');
  liveHub.setTargets(targets);
  return true;
}
