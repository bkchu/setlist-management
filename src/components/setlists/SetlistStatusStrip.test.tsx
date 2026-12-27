import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SetlistStatusStrip } from './SetlistStatusStrip';

describe('SetlistStatusStrip', () => {
  it('renders song count', () => {
    render(
      <SetlistStatusStrip
        summary={{
          songCount: 8,
          needsAttention: 0, toCheck: 0, changing: 0,
          countdown: { kind: 'future', days: 4, dayName: 'Sunday' },
        }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    expect(screen.getByText(/8 songs/)).toBeInTheDocument();
  });

  it('omits the attention segment when needsAttention is 0', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    expect(screen.queryByText(/need attention/i)).not.toBeInTheDocument();
  });

  it('shows attention count in destructive styling when > 0', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 2, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    const el = screen.getByText(/2 need attention/i);
    expect(el.className).toMatch(/destructive|coral/);
  });

  it('should offer to fix the first song when nothing else is left to do', async () => {
    const onResolveFirst = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 1, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
        onResolveFirst={onResolveFirst}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Fix 1 song' }));
    expect(onResolveFirst).toHaveBeenCalledOnce();
  });

  it('disables the charts button when chartsDisabled is true', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled
      />
    );
    expect(screen.getByRole('button', { name: /open charts/i })).toBeDisabled();
  });

  it('invokes onOpenCharts when the button is clicked', async () => {
    const onOpen = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={onOpen}
        chartsDisabled={false}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /open charts/i }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('should open the chords to check from the count', async () => {
    const onCheckChords = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, toCheck: 2, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
        onCheckChords={onCheckChords}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Check 2 charts' }));
    expect(onCheckChords).toHaveBeenCalled();
  });

  it('should lead to the charts on the day itself, whatever is left to check', () => {
    render(
      <SetlistStatusStrip
        summary={{
          songCount: 4,
          needsAttention: 1,
          toCheck: 2,
          changing: 1,
          countdown: { kind: 'today' },
        }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    const getClasses = (name: string) => screen.getByRole('button', { name }).className;

    expect(getClasses('Open charts')).toMatch(/bg-honey|bg-primary/);
    expect(getClasses('Check 2 charts')).not.toMatch(/(^| )(bg-honey|bg-primary)( |$)/);
    expect(screen.getByRole('button', { name: '1 needs attention' })).toBeInTheDocument();
    expect(screen.getByText('1 still changing key')).toBeInTheDocument();
  });

  it('renders Add song button when onAddSong is provided', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
        onAddSong={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /add song/i })).toBeInTheDocument();
  });

  it('invokes onAddSong when Add song button is clicked', async () => {
    const onAddSong = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
        onAddSong={onAddSong}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /add song/i }));
    expect(onAddSong).toHaveBeenCalled();
  });

  it('omits Add song button when onAddSong is not provided', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, toCheck: 0, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    expect(screen.queryByRole('button', { name: /add song/i })).not.toBeInTheDocument();
  });
});
