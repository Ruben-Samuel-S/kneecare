import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Footprints, Inbox } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState } from './EmptyState';
import { KpiCard } from './KpiCard';
import { PageHeader } from './PageHeader';
import { StatusBadge } from './StatusBadge';
import { ConnectionBadge } from './ConnectionBadge';
import { Button } from './ui/button';

describe('StatusBadge', () => {
  it('always shows an icon next to the text', () => {
    const { container } = render(<StatusBadge tone="danger">Stiff knee</StatusBadge>);
    expect(screen.getByText('Stiff knee')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute('data-tone', 'danger');
  });
});

describe('ConnectionBadge', () => {
  it.each([
    [{ status: 'disconnected', source: null }, 'Disconnected'],
    [{ status: 'connecting', source: 'ble' }, 'Connecting…'],
    [{ status: 'reconnecting', source: 'ble' }, 'Reconnecting…'],
    [{ status: 'connected', source: 'ble' }, 'Connected'],
    [{ status: 'connected', source: 'demo' }, 'Demo mode'],
    [{ status: 'connected', source: 'replay' }, 'Replay'],
  ] as const)('%o → %s', (info, label) => {
    render(<ConnectionBadge info={info} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});

describe('KpiCard', () => {
  it('shows value, unit, label and a good trend', () => {
    render(
      <KpiCard
        label="Cadence"
        value={96.4}
        unit="steps/min"
        icon={Footprints}
        trend={{ direction: 'up', text: '+4 vs last session', good: true }}
      />,
    );
    expect(screen.getByText('Cadence')).toBeInTheDocument();
    expect(screen.getByText('96')).toBeInTheDocument();
    expect(screen.getByText('steps/min')).toBeInTheDocument();
    expect(screen.getByText('+4 vs last session')).toHaveClass('text-success-ink');
  });

  it('formats decimals and colours a bad trend', () => {
    render(
      <KpiCard
        label="MAE"
        value={1.84}
        decimals={1}
        unit="°"
        trend={{ direction: 'down', text: 'worse', good: false }}
      />,
    );
    expect(screen.getByText('1.8')).toBeInTheDocument();
    expect(screen.getByText('worse')).toHaveClass('text-danger-ink');
  });

  it('shows an em dash and hides the unit when there is no data', () => {
    render(<KpiCard label="ROM" value={null} unit="°" />);
    expect(screen.getByLabelText('ROM: no data yet')).toHaveTextContent('—');
    expect(screen.queryByText('°')).not.toBeInTheDocument();
  });

  it('accepts text values and a neutral trend', () => {
    render(<KpiCard label="Side" value="Left" trend={{ direction: 'flat', text: 'same' }} />);
    expect(screen.getByText('Left')).toBeInTheDocument();
    expect(screen.getByText('same')).toHaveClass('text-muted-foreground');
  });
});

describe('PageHeader and EmptyState', () => {
  it('renders an h1, sets the tab title, shows actions', () => {
    render(
      <PageHeader title="Patients" description="All patients" actions={<button>Add</button>} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Patients' })).toBeInTheDocument();
    expect(document.title).toBe('Patients · KNEECARE');
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('empty state has a heading, help text and action', () => {
    render(
      <EmptyState icon={Inbox} title="No sessions yet" description="Record a walk." as="h3">
        <button>Try demo</button>
      </EmptyState>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'No sessions yet' })).toBeInTheDocument();
    expect(screen.getByText('Record a walk.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try demo' })).toBeInTheDocument();
  });
});

describe('ConfirmDialog', () => {
  function setup(onConfirm = vi.fn()) {
    render(
      <ConfirmDialog
        trigger={<Button>Delete</Button>}
        title="Delete all data?"
        description="This cannot be undone."
        confirmLabel="Delete everything"
        destructive
        onConfirm={onConfirm}
      />,
    );
    return onConfirm;
  }

  it('does nothing on cancel', async () => {
    const onConfirm = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('alertdialog', { name: 'Delete all data?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('runs the action and closes on confirm', async () => {
    const onConfirm = setup(vi.fn().mockResolvedValue(undefined));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('closes on Escape', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });
});
