import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SetlistRowBlocker, SetlistRowDoubt, SetlistRowKey } from './SetlistRowChip';

describe('SetlistRowKey', () => {
  it.each([
    [{ kind: 'ready', key: 'E' }, "Team's key E. Change it for everyone"],
    [{ kind: 'no-key' }, "Set the team's key"],
  ] as const)('should open the key picker from %o and say who that is for', async (state, name) => {
    const onPickKey = vi.fn();
    render(<SetlistRowKey state={state} onPickKey={onPickKey} />);

    await userEvent.click(screen.getByRole('button', { name }));
    expect(onPickKey).toHaveBeenCalledOnce();
  });
});

describe('SetlistRowBlocker', () => {
  it.each([
    [{ kind: 'no-chart', key: 'E' }, 'No chart yet.', 'Add chart'],
    [{ kind: 'wrong-key', key: 'G', chartKey: 'E' }, 'The chart is in E, not G.', 'See options'],
    [{ kind: 'wrong-key', key: 'G' }, 'The chart may not be in G.', 'See options'],
  ] as const)('should say what is wrong with %o and open the chart', async (state, text, action) => {
    const onFixChart = vi.fn();
    render(<SetlistRowBlocker state={state} onFixChart={onFixChart} />);

    expect(screen.getByText(text).className).toMatch(/coral/);
    await userEvent.click(screen.getByRole('button', { name: action }));
    expect(onFixChart).toHaveBeenCalledOnce();
  });

  it.each([{ kind: 'no-key' }, { kind: 'ready', key: 'E' }, { kind: 'reading', key: 'E' }] as const)(
    'should show nothing for %o',
    (state) => {
      const { container } = render(<SetlistRowBlocker state={state} onFixChart={vi.fn()} />);

      expect(container).toBeEmptyDOMElement();
    }
  );
});

describe('SetlistRowDoubt', () => {
  it('should stay quiet, because the song can be played', async () => {
    const onCheck = vi.fn();
    render(<SetlistRowDoubt count={4} onCheck={onCheck} />);

    expect(screen.getByText("The app isn't sure of 4 chords.").className).not.toMatch(/coral/);
    await userEvent.click(screen.getByRole('button', { name: 'Check them' }));
    expect(onCheck).toHaveBeenCalledOnce();
  });

  it('should not call one chord them', () => {
    render(<SetlistRowDoubt count={1} onCheck={vi.fn()} />);

    expect(screen.getByText("The app isn't sure of 1 chord.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check it' })).toBeInTheDocument();
  });
});
