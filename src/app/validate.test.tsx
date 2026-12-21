import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { braceKneeSeries, interpolateAt } from '@/core/analysis';
import { db, loadSessionSamples, saveSession } from '@/data';
import { sessionInput } from '@/test/sessionFixtures';
import { loadPages } from '@/test/pages';
import { AppRoutes } from './App';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

/** Value shown on a KPI card inside the results. */
function kpi(label: string): string {
  const results = screen.getByRole('region', { name: 'Results' });
  return within(results).getByText(label).nextElementSibling!.textContent;
}

/** A 30 fps "Kinovea" file filmed from `fromMs`, reading 2° below the brace. */
async function videoCsv(sessionId: number, fromMs: number, included = false): Promise<File> {
  const { samples } = await loadSessionSamples(db, sessionId);
  const brace = braceKneeSeries(samples);
  const lines = ['Time (ms);Knee angle'];
  for (let i = 0; i < 400; i++) {
    const t = (i * 1000) / 30;
    const flexion = interpolateAt(brace, fromMs + t) - 2;
    lines.push(
      `${t.toFixed(1)};${(included ? 180 - flexion : flexion).toFixed(3)}`.replace(/\./g, ','),
    );
  }
  return new File([lines.join('\n')], 'walk.csv', { type: 'text/csv' });
}

beforeAll(loadPages, 120_000);

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('Validate', () => {
  it('asks for a session first, and survives a link to a deleted one', async () => {
    renderAt('/validate?session=99');
    expect(await screen.findByText('No recorded sessions')).toBeInTheDocument();
    expect(await screen.findByText('Session not found')).toBeInTheDocument();
    expect(await screen.findByText('No saved runs yet')).toBeInTheDocument();
  });

  it('imports a Kinovea file, aligns it, saves the run and deletes it again', async () => {
    const user = userEvent.setup();
    const id = await saveSession(db, sessionInput({ seconds: 20, pattern: 'mixed' }));
    renderAt('/validate');
    await user.selectOptions(await screen.findByLabelText('Recorded session'), String(id));
    expect(await screen.findByText(/not how accurate the real brace is/)).toBeInTheDocument();

    const input = screen.getByLabelText('Reference CSV file');
    await user.upload(input, new File(['hello'], 'bad.csv', { type: 'text/csv' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/bad.csv: No rows with a time/);

    await user.upload(input, await videoCsv(id, 3000, true));
    expect(await screen.findByText(/walk.csv: 400 points/)).toBeInTheDocument();
    expect(screen.getByLabelText('Angle in the file')).toHaveValue('included');
    expect(screen.getByText(/Auto-aligned/)).toBeInTheDocument();
    const offset = screen.getByLabelText('Offset (ms)');
    expect(Math.abs(Number((offset as HTMLInputElement).value) - 3000)).toBeLessThanOrEqual(3);
    expect(kpi('MAE')).toBe('2.0°');
    expect(kpi('Points (n)')).toBe('400');
    expect(screen.getByText(/on average the brace reads higher/)).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: /Scatter plot .* 400 points/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Error over time/ })).toBeInTheDocument();

    // Moving the slider makes it worse; Auto-align brings it back.
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3400' } });
    expect(parseFloat(kpi('MAE'))).toBeGreaterThan(5);
    expect(screen.getByText(/Best match is/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Auto-align' }));
    expect(kpi('MAE')).toBe('2.0°');

    await user.click(screen.getByRole('button', { name: 'Save run' }));
    expect(await screen.findByText('Validation run saved on this device')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(await db.validationRuns.toArray()).toMatchObject([
      { sessionId: id, refSource: 'kinovea', n: 400 },
    ]);
    await user.click(await screen.findByRole('button', { name: /Delete run from/ }));
    await user.click(await screen.findByRole('button', { name: 'Delete run' }));
    await waitFor(async () => expect(await db.validationRuns.count()).toBe(0));
  });

  it('compares goniometer readings, fills marked events and flags bad cells', async () => {
    const user = userEvent.setup();
    const input = sessionInput({ seconds: 20 });
    const id = await saveSession(db, input);
    const { samples } = await loadSessionSamples(db, id);
    const first = samples[0]!.t;
    await db.sessions.update(id, { markers: [first + 2000, first + 6000] });
    const brace = braceKneeSeries(samples);

    renderAt(`/validate?session=${id}`);
    await user.click(await screen.findByRole('button', { name: 'Goniometer' }));
    await user.click(screen.getByRole('button', { name: 'Use 2 marked events' }));
    expect(screen.getByLabelText('Time in seconds, reading 2')).toHaveValue('6.00');
    expect(screen.getAllByText('Enter an angle')).toHaveLength(2);
    expect(screen.getByText('Waiting for reference data')).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Angle in degrees, reading 1'),
      (interpolateAt(brace, 2000) + 3).toFixed(2),
    );
    await user.type(
      screen.getByLabelText('Angle in degrees, reading 2'),
      (interpolateAt(brace, 6000) - 1).toFixed(2),
    );
    expect(kpi('MAE')).toBe('2.0°');
    expect(kpi('Max error')).toBe('3.0°');
    expect(kpi('Points (n)')).toBe('2');
    expect(screen.getByText(/Auto-align needs 5 points/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add reading' }));
    await user.type(screen.getByLabelText('Time in seconds, reading 3'), '99');
    await user.type(screen.getByLabelText('Angle in degrees, reading 3'), '10');
    expect(kpi('Points (n)')).toBe('2');
    expect(screen.getByText(/1 of 3 reference points fall outside/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove reading 3' }));
    expect(screen.queryByText(/fall outside/)).not.toBeInTheDocument();
  });
});
