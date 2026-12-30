import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Song } from '@/types';
import { renderWithRouter } from '../render-with-router';

const quickSongIds = vi.hoisted(() => ({ current: [] as string[] }));
const updateOneTouchSongs = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));

vi.mock('sonner', () => ({ toast }));

vi.mock('@/components/songs/song-form', () => ({
  SongForm: ({ open, initialTitle }: { open?: boolean; initialTitle?: string }) =>
    open ? <div role="dialog" aria-label={`New song: ${initialTitle}`} /> : null,
}));

vi.mock('@/hooks/use-settings', () => ({
  useSettings: () => ({
    settings: { oneTouchSongs: { songIds: quickSongIds.current } },
    updateOneTouchSongs,
  }),
}));

import { SongList } from '@/components/songs/song-list';

function makeSong(id: string, title: string, artist = ''): Song {
  return { id, title, artist, createdAt: '2026-01-01', updatedAt: '2026-01-01' };
}

const SONGS = [
  makeSong('s1', 'Way Maker', 'Sinach'),
  makeSong('s2', 'Holy Forever', 'Chris Tomlin'),
  makeSong('s3', 'I Enter The Holy of Holies'),
  makeSong('s4', 'Goodness of God'),
];

function renderSongList(initialPath = '/songs') {
  return renderWithRouter(
    <SongList songs={SONGS} onAddSong={vi.fn()} onEditSong={vi.fn()} onDeleteSong={vi.fn()} />,
    { initialPath }
  );
}

function getField() {
  return screen.getByRole('searchbox', { name: 'Search songs' });
}

function listSongLinks() {
  return screen
    .getAllByRole('link')
    .map((link) => link.getAttribute('href')?.replace('/song/', ''));
}

describe('SongList search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    quickSongIds.current = [];
  });

  it('should narrow the list while typing and bring it back when cleared', async () => {
    const user = userEvent.setup();
    await renderSongList();

    await user.type(getField(), 'holy');

    expect(listSongLinks()).toEqual(['s2', 's3']);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 4 songs match');

    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(listSongLinks()).toEqual(['s1', 's2', 's3', 's4']);
    expect(getField()).toHaveFocus();
  });

  it('should keep the search in the address and start from it', async () => {
    const user = userEvent.setup();
    const { router } = await renderSongList('/songs?q=holy');

    expect(getField()).toHaveValue('holy');
    expect(listSongLinks()).toEqual(['s2', 's3']);

    await user.type(getField(), ' forever');

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: 'holy forever' });
    });
  });

  it('should empty the field when the Songs page is opened again without a search', async () => {
    const { router } = await renderSongList('/songs?q=holy');

    await act(() => router.navigate({ to: '/songs' }));

    expect(getField()).toHaveValue('');
    expect(listSongLinks()).toHaveLength(4);
  });

  it('should offer to add what was typed when no song matches', async () => {
    const user = userEvent.setup();
    await renderSongList();

    await user.type(getField(), 'Firm Foundation');
    await user.click(screen.getByRole('button', { name: 'Add as a new song' }));

    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'New song: Firm Foundation' })).toBeInTheDocument();
  });

  it('should move through the results with the keyboard and back to the field', async () => {
    const user = userEvent.setup();
    await renderSongList();

    await user.type(getField(), 'holy{Enter}');
    expect(screen.getByRole('link', { name: /holy forever/i })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: /holy of holies/i })).toHaveFocus();

    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(getField()).toHaveFocus();
  });

  it('should refuse a fourth quick access song instead of reporting it as added', async () => {
    const user = userEvent.setup();
    quickSongIds.current = ['s1', 's2', 's3'];
    await renderSongList();

    await user.click(screen.getByRole('button', { name: 'Quick access for Goodness of God' }));

    expect(updateOneTouchSongs).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Quick access holds 3 songs. Remove one first.');
  });
});
