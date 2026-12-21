import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router';
import { Loading } from '@/components/LoadState';
import { useSession } from '@/store/session';
import { ConnectionBanner } from './ConnectionBanner';
import { ErrorBoundary } from './ErrorBoundary';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { UpdatePrompt } from './UpdatePrompt';

/** Ask before closing or reloading the tab while recording: the session is not saved yet. */
function useLeaveGuard() {
  const recording = useSession((s) => s.recording !== 'idle');
  useEffect(() => {
    if (!recording) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [recording]);
}

/** Sidebar + status bar + page. Pages render into <main id="main">. */
export function AppLayout() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(pathname);
  useLeaveGuard();

  // A new page starts at its top, and screen readers and the keyboard continue from there.
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    main.current?.focus({ preventScroll: true });
    if (navigationType !== 'POP') window.scrollTo(0, 0); // Back restores its own position
  }, [pathname, navigationType]);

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
          ref={main}
          tabIndex={-1}
          className="flex-1 px-4 py-6 outline-none md:px-8 md:py-8 print:p-0"
        >
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
            <ErrorBoundary resetKey={pathname}>
              <Suspense fallback={<Loading />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <UpdatePrompt />
    </div>
  );
}
