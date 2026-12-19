import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { ConnectionBanner } from './ConnectionBanner';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';

/** Sidebar + status bar + page. Pages render into <main id="main">. */
export function AppLayout() {
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-input bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 print:hidden"
      >
        Skip to main content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <StatusBar />
        <ConnectionBanner />
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 px-4 py-6 outline-none md:px-8 md:py-8 print:p-0"
        >
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
            <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
