import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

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

function LocationProbe() {
  const location = useLocation();

  return (
    <output data-testid="location">
      {location.pathname}|{JSON.stringify(location.state)}
    </output>
  );
}

function renderSetlistList(state: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/setlists', state }]}>
      <SetlistList
        setlists={[]}
        onAddSetlist={vi.fn()}
        onEditSetlist={vi.fn()}
        onDeleteSetlist={vi.fn()}
      />
      <LocationProbe />
    </MemoryRouter>
  );
}

function renderSongList(state: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/songs', state }]}>
      <SongList
        songs={[]}
        onAddSong={vi.fn()}
        onEditSong={vi.fn()}
        onDeleteSong={vi.fn()}
      />
      <LocationProbe />
    </MemoryRouter>
  );
}

describe('SetlistList opened with the open-new route state', () => {
  it('should open the new-setlist form and clear the route state', async () => {
    renderSetlistList({ openNew: true });

    expect(await screen.findByRole('dialog', { name: 'New setlist' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/setlists|null');
    });
    expect(screen.getByRole('dialog', { name: 'New setlist' })).toBeInTheDocument();
  });

  it('should leave the form closed without the route state', () => {
    renderSetlistList(null);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('SongList opened with the open-new route state', () => {
  it('should open the new-song form and clear the route state', async () => {
    renderSongList({ openNew: true });

    expect(await screen.findByRole('dialog', { name: 'New song' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/songs|null');
    });
    expect(screen.getByRole('dialog', { name: 'New song' })).toBeInTheDocument();
  });

  it('should leave the form closed without the route state', () => {
    renderSongList(null);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
