import { lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { HomePage } from '@/features/connect';
import { AppLayout } from './layout/AppLayout';
import { NotFound } from './NotFound';

// Home is in the main bundle; every other screen loads on first visit (code splitting).
const PatientsPage = lazy(() =>
  import('@/features/patients').then((m) => ({ default: m.PatientsPage })),
);
const CalibratePage = lazy(() =>
  import('@/features/calibrate').then((m) => ({ default: m.CalibratePage })),
);
const LivePage = lazy(() => import('@/features/live').then((m) => ({ default: m.LivePage })));
const ReportPage = lazy(() => import('@/features/report').then((m) => ({ default: m.ReportPage })));
const ProgressPage = lazy(() =>
  import('@/features/progress').then((m) => ({ default: m.ProgressPage })),
);
const ValidatePage = lazy(() =>
  import('@/features/validate').then((m) => ({ default: m.ValidatePage })),
);
const DevicePage = lazy(() => import('@/features/device').then((m) => ({ default: m.DevicePage })));
const SettingsPage = lazy(() =>
  import('@/features/settings').then((m) => ({ default: m.SettingsPage })),
);

/** Routes from plan Section 3, all inside the sidebar + status bar layout. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="patients" element={<PatientsPage />} />
        <Route path="calibrate" element={<CalibratePage />} />
        <Route path="session/live" element={<LivePage />} />
        <Route path="session/:id" element={<ReportPage />} />
        <Route path="progress" element={<ProgressPage />} />
        <Route path="progress/:pid" element={<ProgressPage />} />
        <Route path="validate" element={<ValidatePage />} />
        <Route path="device" element={<DevicePage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

/** Router basename follows Vite's base path so GitHub Pages deep links work. */
const basename = import.meta.env.BASE_URL.replace(/\/$/, '');

export function App() {
  return (
    <BrowserRouter basename={basename}>
      <AppRoutes />
    </BrowserRouter>
  );
}
