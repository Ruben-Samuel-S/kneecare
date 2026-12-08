export type Unsubscribe = () => void;

/**
 * Minimal typed event emitter. A listener that throws never breaks the source loop or the
 * other listeners: the error is re-thrown asynchronously so it still shows in the console.
 */
export class Emitter<Args extends unknown[]> {
  private listeners = new Set<(...args: Args) => void>();

  on(listener: (...args: Args) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(...args: Args): void {
    for (const l of this.listeners) {
      try {
        l(...args);
      } catch (err) {
        queueMicrotask(() => {
          throw err;
        });
      }
    }
  }

  get size(): number {
    return this.listeners.size;
  }

  clear(): void {
    this.listeners.clear();
  }
}
