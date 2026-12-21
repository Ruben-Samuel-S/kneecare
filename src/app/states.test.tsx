import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db } from '@/data';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { useSession } from '@/store/session';
import { loadPages } from '@/test/pages';
import { AppRoutes } from './App';
import { ErrorBoundary } from './layout/ErrorBoundary';
import { UpdatePrompt } from './layout/UpdatePrompt';

beforeAll(loadPages, 120_000);

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

afterEach(() => {
  vi.restoreAllMocks();
  useSession.getState().stop();
});

describe('storage errors', () => {
  it.each([
    ['/', 'sessions'],
    ['/patients', 'patients'],
    ['/progress', 'patients'],
    ['/progress/1', 'patients'],
    ['/session/1', 'sessions'],
    ['/validate', 'sessions'],
  ] as const)('%s says what went wrong instead of loading for ever', async (path, table) => {
    const fail = () => {
      throw new Error('storage is blocked');
    };
    vi.spyOn(db[table], 'orderBy').mockImplementation(fail);
    vi.spyOn(db[table], 'get').mockImplementation(fail);
    renderAt(path);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Could not read the data.*storage is blocked/,
    );
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
  });
});

describe('ErrorBoundary', () => {
  const Broken = ({ message }: { message: string }) => {
    throw new Error(message);
  };

  it('explains a crash and clears it on the next page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Broken message="boom" />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/stopped working.*Details: boom/);
    rerender(
      <ErrorBoundary resetKey="/b">
        <p>next page</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('next page')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a failed download is named as such; a running recording blocks the reload', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    useSession.getState().start();
    render(
      <ErrorBoundary resetKey="/a">
        <Broken message="Failed to fetch dynamically imported module: /x.js" />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('This page did not load');
    expect(screen.getByRole('alert')).toHaveTextContent(/Your recording is still running/);
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeDisabled();
  });
});

describe('UpdatePrompt', () => {
  const update = vi.fn(() => Promise.resolve());
  const worker = (needRefresh: boolean, offlineReady: boolean) =>
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [needRefresh, vi.fn()],
      offlineReady: [offlineReady, vi.fn()],
      updateServiceWorker: update,
    });
  afterEach(() => worker(false, false));

  it('updates only when asked, and never during a recording', async () => {
    worker(true, false);
    const { rerender } = render(<UpdatePrompt />);
    await userEvent.click(screen.getByRole('button', { name: 'Update now' }));
    expect(update).toHaveBeenCalledExactlyOnceWith(true);
    useSession.getState().start();
    rerender(<UpdatePrompt />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Update now' })).toBeDisabled());
    expect(screen.getByRole('status')).toHaveTextContent(/Stop the recording to update/);
  });

  it('says when the app works offline', () => {
    worker(false, true);
    render(<UpdatePrompt />);
    expect(screen.getByRole('status')).toHaveTextContent(/works offline/);
    expect(screen.queryByRole('button', { name: 'Update now' })).not.toBeInTheDocument();
  });
});

describe('navigation and leaving', () => {
  it('moves focus to the new page', async () => {
    renderAt('/settings');
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    expect(screen.getByRole('main')).not.toHaveFocus();
    await userEvent.click(screen.getByRole('link', { name: 'Patients' }));
    await screen.findByRole('heading', { level: 1, name: 'Patients' });
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('asks before the tab closes only while recording', async () => {
    renderAt('/settings');
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    const leave = () => fireEvent(window, new Event('beforeunload', { cancelable: true }));
    expect(leave()).toBe(true);
    useSession.getState().start();
    await waitFor(() => expect(leave()).toBe(false)); // default prevented: the browser asks
    useSession.getState().stop();
    await waitFor(() => expect(leave()).toBe(true));
  });
});

describe('useLiveQuery', () => {
  it("never returns the old query's result for new deps", async () => {
    const seen: string[] = [];
    const { result, rerender } = renderHook(
      ({ id }) => {
        const r = useLiveQuery(() => Promise.resolve(`patient ${id}`), [id]);
        seen.push(`${id}: ${r.data}`);
        return r;
      },
      { initialProps: { id: 1 } },
    );
    await waitFor(() => expect(result.current.data).toBe('patient 1'));
    rerender({ id: 2 });
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data).toBe('patient 2'));
    expect(seen).not.toContain('2: patient 1');
  });
});
