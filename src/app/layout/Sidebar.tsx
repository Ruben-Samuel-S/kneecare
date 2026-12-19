import { Link, useLocation } from 'react-router';
import { BrandMark } from '@/components/BrandMark';
import { cn } from '@/lib/utils';
import { NAV_ITEMS, isNavActive } from './nav';

/**
 * Navy sidebar (docs/ui-reference.webp). Full width with labels from 1024 px; an icon rail
 * below that (tablet). Labels stay in the DOM for screen readers.
 */
export function Sidebar() {
  const { pathname } = useLocation();

  return (
    <aside className="sticky top-0 flex h-dvh w-[72px] shrink-0 flex-col bg-gradient-to-b from-sidebar to-sidebar-deep text-sidebar-foreground lg:w-64 print:hidden">
      <Link
        to="/"
        className="flex h-16 items-center justify-center px-4 lg:justify-start lg:px-5"
        aria-label="KNEECARE home"
      >
        <BrandMark className="lg:hidden" compact />
        <BrandMark className="hidden lg:flex" />
      </Link>

      <nav aria-label="Main" className="mt-4 flex-1 px-3">
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item, pathname);
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group relative flex h-11 items-center justify-center gap-3 rounded-input px-3 text-sm font-medium transition-colors lg:justify-start',
                    'focus-visible:outline-accent',
                    active
                      ? 'bg-sidebar-active text-white'
                      : 'text-sidebar-foreground/85 hover:bg-white/8 hover:text-white',
                  )}
                >
                  {active && (
                    <span
                      className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-accent"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={cn('size-5 shrink-0', active && 'text-accent')}
                    aria-hidden="true"
                  />
                  <span className="sr-only lg:not-sr-only">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <p className="hidden px-5 pb-5 text-xs font-medium tracking-wide text-sidebar-foreground/60 lg:block">
        Monitor · Analyse · Improve
      </p>
    </aside>
  );
}
