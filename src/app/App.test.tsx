import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';

describe('App', () => {
  it('renders the home page', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Smart Knee Orthosis' }),
    ).toBeInTheDocument();
  });

  it('toggles dark mode', async () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /switch to dark mode/i });
    await userEvent.click(toggle);
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeInTheDocument();
  });
});
