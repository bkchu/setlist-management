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
          needsAttention: 0,
          countdown: { kind: 'future', days: 4, dayName: 'Sunday' },
        }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    expect(screen.getByText(/8 songs/)).toBeInTheDocument();
  });

  it('omits the attention segment when needsAttention is 0', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    expect(screen.queryByText(/need attention/i)).not.toBeInTheDocument();
  });

  it('shows attention count in destructive styling when > 0', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 2, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    const el = screen.getByText(/2 need attention/i);
    expect(el.className).toMatch(/destructive|coral/);
  });

  it('disables the rehearsal button when rehearsalDisabled is true', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled
      />
    );
    expect(screen.getByRole('button', { name: /open rehearsal/i })).toBeDisabled();
  });

  it('invokes onOpenRehearsal when the button is clicked', async () => {
    const onOpen = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, countdown: null }}
        onOpenRehearsal={onOpen}
        rehearsalDisabled={false}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /open rehearsal/i }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('renders Add song button when onAddSong is provided', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
        onAddSong={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /add song/i })).toBeInTheDocument();
  });

  it('invokes onAddSong when Add song button is clicked', async () => {
    const onAddSong = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
        onAddSong={onAddSong}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /add song/i }));
    expect(onAddSong).toHaveBeenCalled();
  });

  it('omits Add song button when onAddSong is not provided', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 4, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    expect(screen.queryByRole('button', { name: /add song/i })).not.toBeInTheDocument();
  });
});
