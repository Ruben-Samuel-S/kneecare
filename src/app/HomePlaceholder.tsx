import { Activity, AlertTriangle, CheckCircle2, Moon, Sun, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme } from './useTheme';

const swatches = [
  { name: 'primary', className: 'bg-primary' },
  { name: 'accent', className: 'bg-accent' },
  { name: 'success', className: 'bg-success' },
  { name: 'warning', className: 'bg-warning' },
  { name: 'danger', className: 'bg-danger' },
  { name: 'surface', className: 'bg-surface border' },
] as const;

/** Temporary home page: proves the toolchain and design tokens. Replaced in Prompt 3. */
export function HomePlaceholder() {
  const { theme, toggle } = useTheme();

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-8 p-8">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Activity className="size-8 text-accent" aria-hidden="true" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Smart Knee Orthosis</h1>
            <p className="text-sm text-muted-foreground">
              Real-time gait monitoring and rehabilitation feedback
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={toggle}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </header>

      <section className="rounded-card bg-card p-8 text-center shadow-soft">
        <p className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
          Knee angle
        </p>
        <p className="tnum text-8xl font-semibold text-primary dark:text-foreground">
          42.5<span className="align-top text-5xl text-muted-foreground">°</span>
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Project setup complete. The live screen arrives in Prompt 4.
        </p>
      </section>

      <section aria-labelledby="tokens-heading" className="flex flex-col gap-4">
        <h2 id="tokens-heading" className="text-lg font-semibold">
          Design tokens
        </h2>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
          {swatches.map((s) => (
            <li key={s.name} className="flex flex-col gap-2">
              <span className={`h-12 rounded-input ${s.className}`} />
              <span className="font-mono text-xs text-muted-foreground">{s.name}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3 text-sm font-medium">
          <span className="inline-flex items-center gap-1.5 text-success">
            <CheckCircle2 className="size-4" aria-hidden="true" /> Within target
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-warning px-2.5 py-0.5 text-warning-foreground">
            <AlertTriangle className="size-4" aria-hidden="true" /> Hyperextension
          </span>
          <span className="inline-flex items-center gap-1.5 text-danger">
            <XCircle className="size-4" aria-hidden="true" /> Stiff knee
          </span>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button>Connect brace</Button>
          <Button variant="outline">Try demo mode</Button>
        </div>
      </section>
    </main>
  );
}
