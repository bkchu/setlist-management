import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SetlistRowChip } from './SetlistRowChip';

describe('SetlistRowChip', () => {
  it('renders the key letter when readiness is ready', () => {
    render(<SetlistRowChip state={{ kind: 'ready', key: 'E' }} onResolveBlocker={vi.fn()} />);
    expect(screen.getByText('E')).toBeInTheDocument();
  });

  it('renders "+ key" chip when readiness is no-key, with button role and aria-label', async () => {
    const onResolve = vi.fn();
    render(<SetlistRowChip state={{ kind: 'no-key' }} onResolveBlocker={onResolve} />);

    const chip = screen.getByRole('button', { name: /set a key/i });
    expect(chip).toHaveTextContent('+');
    expect(chip).toHaveTextContent('key');

    await userEvent.click(chip);
    expect(onResolve).toHaveBeenCalledWith('pick-key');
  });

  it('renders "no chart" chip when readiness is no-chart, with button role and aria-label that includes the key', async () => {
    const onResolve = vi.fn();
    render(<SetlistRowChip state={{ kind: 'no-chart', key: 'E' }} onResolveBlocker={onResolve} />);

    const chip = screen.getByRole('button', { name: /add a chart for e/i });
    expect(chip).toHaveTextContent('no chart');

    await userEvent.click(chip);
    expect(onResolve).toHaveBeenCalledWith('add-chart');
  });

  it('should open the song from its key and the chords from what is left to check', async () => {
    const onResolve = vi.fn();
    const onCheckChords = vi.fn();
    render(
      <SetlistRowChip
        state={{ kind: 'ready', key: 'E', checkCount: 4 }}
        onResolveBlocker={onResolve}
        onCheckChords={onCheckChords}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Check 4 chords' }));
    expect(onCheckChords).toHaveBeenCalledOnce();
    expect(onResolve).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /key e/i }));
    expect(onResolve).toHaveBeenCalledWith('pick-key');
    expect(onCheckChords).toHaveBeenCalledOnce();
  });
});
