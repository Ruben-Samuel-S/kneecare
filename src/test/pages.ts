/**
 * Loads the lazy pages before a test starts its clock: on a busy machine the first import (the
 * report page pulls in Recharts) can take longer than a query waits. Use in `beforeAll`.
 */
export const loadPages = () =>
  Promise.all([
    import('@/features/patients'),
    import('@/features/calibrate'),
    import('@/features/live'),
    import('@/features/report'),
    import('@/features/progress'),
    import('@/features/validate'),
    import('@/features/device'),
    import('@/features/settings'),
  ]);
