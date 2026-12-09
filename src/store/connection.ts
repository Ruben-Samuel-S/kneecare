import { create } from 'zustand';

/** 'lost': the link dropped and the automatic reconnect tries failed (source kept). */
export type ConnectionStatus =
  'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'lost';
export type SourceKind = 'ble' | 'demo' | 'replay';

export interface ConnectionInfo {
  status: ConnectionStatus;
  source: SourceKind | null;
  deviceName: string | null;
  firmware: string | null;
  /** 0–100, null when unknown. */
  battery: number | null;
  /** Brace says its standing zero is set. */
  calibrated: boolean | null;
  packetRateHz: number | null;
  dropped: number;
  badPackets: number;
  lastError: string | null;
}

interface ConnectionState extends ConnectionInfo {
  update: (patch: Partial<ConnectionInfo>) => void;
  reset: () => void;
}

export const DISCONNECTED: ConnectionInfo = {
  status: 'disconnected',
  source: null,
  deviceName: null,
  firmware: null,
  battery: null,
  calibrated: null,
  packetRateHz: null,
  dropped: 0,
  badPackets: 0,
  lastError: null,
};

/**
 * Data-source connection shown in the status bar and on Home / Device. Written by the live
 * hub (src/store/liveHub.ts); components only read it. Connect / disconnect via `liveHub`.
 */
export const useConnection = create<ConnectionState>()((set) => ({
  ...DISCONNECTED,
  update: (patch) => set(patch),
  reset: () => set({ ...DISCONNECTED }),
}));
