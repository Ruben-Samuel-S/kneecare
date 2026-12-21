import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Screens are lazy-loaded (the report one with Recharts): the first import can be slow on a
// busy or coverage-instrumented run.
configure({ asyncUtilTimeout: 30_000 });

// The PWA plugin's virtual module exists only in a real Vite build.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: vi.fn(() => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  })),
}));

afterEach(() => {
  cleanup();
});

// jsdom has no layout, so nothing to scroll.
window.scrollTo = () => undefined;

// jsdom has no matchMedia; the theme code needs it.
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

// jsdom has no canvas: give uPlot a 2D context that accepts every call and draws nothing.
HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement) {
  const noop = () => undefined;
  const target = { canvas: this, measureText: () => ({ width: 0 }) };
  return new Proxy(target, {
    get: (t, key) => (key in t ? t[key as keyof typeof t] : noop),
    set: () => true,
  });
} as unknown as typeof HTMLCanvasElement.prototype.getContext;

if (typeof globalThis.Path2D === 'undefined') {
  globalThis.Path2D = class {
    addPath() {}
    closePath() {}
    moveTo() {}
    lineTo() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    arc() {}
    arcTo() {}
    ellipse() {}
    rect() {}
    roundRect() {}
  } as unknown as typeof Path2D;
}
