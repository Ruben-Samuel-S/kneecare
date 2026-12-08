// Test-only loader for docs/protocol-vectors.json, validated with Zod.
import { z } from 'zod';
import raw from '../../docs/protocol-vectors.json';

const Decoded = z.object({
  seq: z.number(),
  t: z.number(),
  knee: z.number(),
  thigh: z.number(),
  shank: z.number(),
  gyro: z.number(),
  phase: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  events: z.number(),
  flags: z.number(),
  fsrHeel: z.number(),
  fsrFore: z.number(),
  battery: z.number(),
  eventBits: z.object({
    heelStrike: z.boolean(),
    toeOff: z.boolean(),
    stiffKneeCue: z.boolean(),
    hyperextensionCue: z.boolean(),
  }),
  flagBits: z.object({
    calibrated: z.boolean(),
    fsrFitted: z.boolean(),
    thighImuError: z.boolean(),
    shankImuError: z.boolean(),
    cueEnabled: z.boolean(),
  }),
});

const Vectors = z.object({
  protocol: z.literal('2.0'),
  packets: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      hex: z.string(),
      fields: z.record(z.string(), z.number()),
      decoded: Decoded,
    }),
  ),
  invalidPackets: z.array(
    z.object({
      name: z.string(),
      hex: z.string(),
      error: z.enum(['length', 'phase', 'battery', 'range']),
    }),
  ),
  sequences: z.array(
    z.object({
      name: z.string(),
      seqs: z.array(z.number()),
      dropped: z.number(),
      duplicates: z.number(),
    }),
  ),
  commands: z.array(
    z.object({
      name: z.string(),
      hex: z.string(),
      decoded: z.record(z.string(), z.union([z.string(), z.number()])),
    }),
  ),
  invalidCommands: z.array(
    z.object({ name: z.string(), hex: z.string(), error: z.enum(['length', 'opcode', 'value']) }),
  ),
  status: z.array(
    z.object({
      name: z.string(),
      json: z.string(),
      decoded: z.object({
        firmware: z.string(),
        battery: z.number(),
        calibrated: z.boolean(),
        rateHz: z.number(),
        errorCode: z.number(),
      }),
    }),
  ),
  invalidStatus: z.array(
    z.object({ name: z.string(), json: z.string(), error: z.enum(['json', 'schema', 'length']) }),
  ),
});

export const vectors = Vectors.parse(raw);
