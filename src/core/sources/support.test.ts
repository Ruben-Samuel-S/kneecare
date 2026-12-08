import { Emitter } from './Emitter';
import { Prng } from './prng';
import { RateMeter } from './RateMeter';

describe('Emitter', () => {
  it('delivers to listeners and unsubscribes', () => {
    const e = new Emitter<[number]>();
    const got: number[] = [];
    const off = e.on((n) => got.push(n));
    e.emit(1);
    off();
    e.emit(2);
    expect(got).toEqual([1]);
    expect(e.size).toBe(0);
  });

  it('a throwing listener does not stop the others', () => {
    const spy = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(() => {});
    const e = new Emitter<[]>();
    const ok = vi.fn();
    e.on(() => {
      throw new Error('boom');
    });
    e.on(ok);
    e.emit();
    expect(ok).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
    e.clear();
    expect(e.size).toBe(0);
  });
});

describe('RateMeter', () => {
  it('measures events per second and decays to 0 when idle', () => {
    let now = 0;
    const m = new RateMeter(() => now);
    expect(m.hz).toBe(0);
    for (let i = 0; i <= 100; i++) {
      now = i * 20;
      m.tick();
    }
    expect(m.hz).toBeCloseTo(50, 0);
    now += 5000;
    expect(m.hz).toBe(0);
    m.reset();
    expect(m.hz).toBe(0);
  });
});

describe('Prng', () => {
  it('is reproducible and roughly standard normal', () => {
    const a = new Prng(5);
    const b = new Prng(5);
    expect(a.next()).toBe(b.next());
    const g = new Prng(9);
    const xs = Array.from({ length: 4000 }, () => g.gaussian());
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.06);
    expect(sd).toBeGreaterThan(0.94);
    expect(sd).toBeLessThan(1.06);
  });
});
