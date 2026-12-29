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
          changing: 0,
          countdown: { kind: 'future', days: 4, dayName: 'Sunday' },
        }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    expect(screen.getByText(/8 songs/)).toBeInTheDocument();
  });

  it('disables the charts button when chartsDisabled is true', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, changing: 0, countdown: null }}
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
        summary={{ songCount: 8, changing: 0, countdown: null }}
        onOpenCharts={onOpen}
        chartsDisabled={false}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /open charts/i }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('should lead to the charts and only mention what is still on its way', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, changing: 1, countdown: { kind: 'today' } }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );

    expect(screen.getByRole('button', { name: 'Open charts' }).className).toMatch(/bg-honey/);
    expect(screen.getByText('1 still changing key')).toBeInTheDocument();
    expect(screen.queryByText(/attention/)).not.toBeInTheDocument();
  });

  it('renders Add song button when onAddSong is provided', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, changing: 0, countdown: null }}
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
        summary={{ songCount: 4, changing: 0, countdown: null }}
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
        summary={{ songCount: 4, changing: 0, countdown: null }}
        onOpenCharts={vi.fn()}
        chartsDisabled={false}
      />
    );
    expect(screen.queryByRole('button', { name: /add song/i })).not.toBeInTheDocument();
  });
});
