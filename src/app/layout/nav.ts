import type { LucideIcon } from 'lucide-react';
import { Activity, ClipboardCheck, Cpu, House, Settings, TrendingUp, Users } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Also highlight for these path prefixes. */
  matches?: string[];
}

/** Sidebar order from Prompt 3. Calibration and reports open from Home / Live / Progress. */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/patients', label: 'Patients', icon: Users },
  { to: '/session/live', label: 'Live Session', icon: Activity, matches: ['/calibrate'] },
  { to: '/progress', label: 'Progress', icon: TrendingUp, matches: ['/session/'] },
  { to: '/validate', label: 'Validate', icon: ClipboardCheck },
  { to: '/device', label: 'Device', icon: Cpu },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function isNavActive(item: NavItem, pathname: string): boolean {
  if (item.to === '/') return pathname === '/';
  if (pathname === item.to || pathname.startsWith(`${item.to}/`)) return true;
  // /session/live belongs to Live Session; other /session/:id pages are reports (Progress).
  if (item.to === '/progress' && pathname === '/session/live') return false;
  return (item.matches ?? []).some((m) => pathname.startsWith(m));
}
