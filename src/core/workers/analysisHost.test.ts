import { DEFAULT_TARGETS } from '@/core/protocol';
import { simulate } from '@/test/gaitHelpers';
import { AnalysisHost, type AnalysisResponse } from './analysisHost';

const options = { targets: DEFAULT_TARGETS };

describe('AnalysisHost (worker message handling)', () => {
  it('runs a live session: start → samples → updates → finish → result', () => {
    const host = new AnalysisHost();
    const { samples } = simulate({ pattern: 'stiff-knee', seed: 31 }, 20);
    expect(host.handle({ type: 'start', options })).toEqual([]);

    const updates: AnalysisResponse[] = [];
    for (let i = 0; i < samples.length; i += 3) {
      updates.push(...host.handle({ type: 'samples', samples: samples.slice(i, i + 3) }));
    }
    expect(updates.length).toBeGreaterThan(10);
    const last = updates.at(-1)!;
    expect(last.type).toBe('update');
    if (last.type === 'update') expect(last.kpis.stiffKneeCount).toBeGreaterThan(5);

    host.handle({ type: 'targets', targets: { ...DEFAULT_TARGETS, swingMinDeg: 25 } });
    const result = host.handle({ type: 'finish', id: 7 }).at(-1)!;
    expect(result).toMatchObject({ type: 'result', id: 7 });
    if (result.type === 'result') expect(result.analysis.summary.strideCount).toBeGreaterThan(10);

    // The session is closed now.
    expect(host.handle({ type: 'samples', samples })[0]!.type).toBe('error');
    expect(host.handle({ type: 'finish', id: 8 })[0]).toMatchObject({ type: 'error', id: 8 });
  });

  it('analyzes a whole recording on request', () => {
    const host = new AnalysisHost();
    const { samples } = simulate({ pattern: 'normal', seed: 32 }, 20);
    const [r] = host.handle({ type: 'analyze', id: 1, samples, options });
    expect(r).toMatchObject({ type: 'result', id: 1 });
    if (r?.type === 'result') expect(r.analysis.faults).toEqual([]);
  });

  it('turns exceptions into error messages', () => {
    const host = new AnalysisHost();
    const bad = { targets: DEFAULT_TARGETS, bufferSeconds: -1 };
    const [r] = host.handle({ type: 'analyze', id: 3, samples: [], options: bad });
    expect(r).toMatchObject({ type: 'error', id: 3 });
  });
});
