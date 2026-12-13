import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import type { HistoryState } from '@tanstack/react-router';
import { LocationProbe } from '../location-probe';
import { renderWithRouter } from '../render-with-router';

vi.mock('@/components/setlists/setlist-form', () => ({
  SetlistForm: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="New setlist" /> : null,
}));

vi.mock('@/components/songs/song-form', () => ({
  SongForm: ({ open }: { open?: boolean }) =>
    open ? <div role="dialog" aria-label="New song" /> : null,
}));

vi.mock('@/hooks/use-settings', () => ({
  useSettings: () => ({
    settings: { oneTouchSongs: { songIds: [] } },
    updateOneTouchSongs: vi.fn(),
  }),
}));

import { SetlistList } from '@/components/setlists/setlist-list';
import { SongList } from '@/components/songs/song-list';

function renderSetlistList(initialState: HistoryState | null) {
  return renderWithRouter(
    <>
      <SetlistList
        setlists={[]}
        onAddSetlist={vi.fn()}
        onEditSetlist={vi.fn()}
        onDeleteSetlist={vi.fn()}
      />
      <LocationProbe />
    </>,
    { initialPath: '/setlists', initialState }
  );
}

function renderSongList(initialState: HistoryState | null) {
  return renderWithRouter(
    <>
      <SongList
        songs={[]}
        onAddSong={vi.fn()}
        onEditSong={vi.fn()}
        onDeleteSong={vi.fn()}
      />
      <LocationProbe />
    </>,
    { initialPath: '/songs', initialState }
  );
}

describe('SetlistList opened with the open-new route state', () => {
  it('should open the new-setlist form and clear the route state', async () => {
    await renderSetlistList({ openNew: true });

    expect(await screen.findByRole('dialog', { name: 'New setlist' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/setlists|null');
    });
    expect(screen.getByRole('dialog', { name: 'New setlist' })).toBeInTheDocument();
  });

  it('should leave the form closed without the route state', async () => {
    await renderSetlistList(null);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('SongList opened with the open-new route state', () => {
  it('should open the new-song form and clear the route state', async () => {
    await renderSongList({ openNew: true });

    expect(await screen.findByRole('dialog', { name: 'New song' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/songs|null');
    });
    expect(screen.getByRole('dialog', { name: 'New song' })).toBeInTheDocument();
  });

  it('should leave the form closed without the route state', async () => {
    await renderSongList(null);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
