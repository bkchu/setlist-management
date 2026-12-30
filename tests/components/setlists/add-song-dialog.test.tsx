import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Setlist, Song } from '@/types';

vi.mock('react-pdf', () => ({
  Document: () => null,
  Page: () => null,
  pdfjs: { GlobalWorkerOptions: {} },
}));
vi.mock('@/lib/pdf-worker', () => ({}));
vi.mock('@/components/songs/song-file-uploader', () => ({ SongFileUploader: () => null }));

const library = vi.hoisted(() => ({ songs: [] as Song[], hasLoaded: true, error: null as string | null }));
const createSong = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/use-songs', () => ({ useSongs: () => library }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: { organizationId: 'org-1' } }) }));
vi.mock('@/api/songs/post', () => ({ useCreateSong: () => ({ mutateAsync: createSong }) }));

import { AddSongDialog } from '@/components/setlists/AddSongDialog';

function makeSong(id: string, title: string, playedKeys: Array<[string, string]> = []): Song {
  return {
    id,
    title,
    artist: '',
    createdAt: '2025-01-01',
    updatedAt: '2025-01-01',
    keyHistory: playedKeys.map(([key, playedAt]) => ({
      id: `${id}-${playedAt}`,
      key,
      playedAt,
      setlistId: 'past',
      setlistName: 'Past',
    })),
  };
}

const TAKEN = makeSong('taken', 'What a beautiful name');
const SETLIST: Setlist = {
  id: 'setlist-1',
  name: 'Sunday',
  date: '2026-03-01T10:00:00.000Z',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  songs: [
    { id: 'entry-1', songId: 'taken', order: 1, key: 'D', notes: '', title: TAKEN.title, artist: '', song: TAKEN },
  ],
};

function Harness({ onSongAdded }: { onSongAdded: () => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <QueryClientProvider client={new QueryClient()}>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open
      </button>
      <AddSongDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        setlist={SETLIST}
        onSongAdded={onSongAdded}
      />
    </QueryClientProvider>
  );
}

async function openDialog() {
  const user = userEvent.setup();
  const onSongAdded = vi.fn().mockResolvedValue(undefined);

  render(<Harness onSongAdded={onSongAdded} />);
  await user.click(screen.getByRole('button', { name: 'Open' }));

  return { user, onSongAdded, field: screen.getByRole('searchbox', { name: 'Search songs' }) };
}

describe('AddSongDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    library.hasLoaded = true;
    library.error = null;
    library.songs = [
      TAKEN,
      makeSong('yours', 'I’m Yours', [
        ['E', '2025-10-16T05:00:00Z'],
        ['D', '2025-08-09T05:00:00Z'],
      ]),
      makeSong('goodness', 'Goodness of God'),
    ];
  });

  it('should show a song that is already in the setlist instead of saying there is none', async () => {
    const { user, field } = await openDialog();

    await user.type(field, 'beautiful name');

    expect(screen.getByText('In this setlist')).toBeInTheDocument();
    expect(screen.queryByText(/no song matches/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /what a beautiful name/i })).not.toBeInTheDocument();
  });

  it('should add the picked song in the key it was last played in', async () => {
    const { user, field, onSongAdded } = await openDialog();

    await user.type(field, 'im yours{Enter}{Enter}');

    expect(screen.getByRole('button', { name: /^E Oct 16/ })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Add in E' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onSongAdded).toHaveBeenCalledWith(
      expect.objectContaining({ songId: 'yours', key: 'E' }),
      undefined
    );
  });

  it('should carry the typed title into a new song', async () => {
    const { user, field } = await openDialog();

    await user.type(field, 'Firm Foundation');

    expect(screen.getByText(/no song matches/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create “Firm Foundation”' }));

    expect(screen.getByLabelText('Title')).toHaveValue('Firm Foundation');
    expect(screen.queryByText(/you may already have this song/i)).not.toBeInTheDocument();
  });

  it('should warn about a second copy and let the first one be used instead', async () => {
    const { user } = await openDialog();

    await user.click(screen.getByRole('button', { name: 'Create a new song' }));
    await user.type(screen.getByLabelText('Title'), 'Goodness of God (live)');

    expect(screen.getByText(/you may already have this song/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /goodness of god/i }));

    expect(within(screen.getByRole('dialog')).getByRole('heading')).toHaveTextContent('Goodness of God');
    expect(createSong).not.toHaveBeenCalled();
  });

  it('should start with the search again after a song was created', async () => {
    const { user, field, onSongAdded } = await openDialog();

    createSong.mockResolvedValue(makeSong('new', 'Firm Foundation'));
    await user.type(field, 'Firm Foundation');
    await user.click(screen.getByRole('button', { name: /^create/i }));
    await user.click(screen.getByRole('button', { name: 'G' }));
    await user.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Open' }));

    expect(onSongAdded).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('searchbox', { name: 'Search songs' })).toHaveValue('');
  });

  it('should add the created song on a second try instead of creating it again', async () => {
    const { user, field, onSongAdded } = await openDialog();

    createSong.mockResolvedValue(makeSong('new', 'Firm Foundation'));
    onSongAdded.mockRejectedValueOnce(new Error('offline'));
    await user.type(field, 'Firm Foundation');
    await user.click(screen.getByRole('button', { name: /^create/i }));
    await user.click(screen.getByRole('button', { name: 'G' }));
    await user.click(screen.getByRole('button', { name: 'Add song' }));
    await user.click(await screen.findByRole('button', { name: 'Add in G' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createSong).toHaveBeenCalledTimes(1);
    expect(onSongAdded).toHaveBeenLastCalledWith(
      expect.objectContaining({ songId: 'new', key: 'G' }),
      undefined
    );
  });

  it('should not offer a new song while the library could not be loaded', async () => {
    library.songs = [];
    library.hasLoaded = false;
    library.error = 'Failed to fetch';
    await openDialog();

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your songs");
    expect(screen.queryByText(/library is empty/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create a new song' })).toBeDisabled();
  });

  it('should clear the search on the first Escape and close on the second', async () => {
    const { user, field } = await openDialog();

    await user.type(field, 'good{Escape}');
    expect(field).toHaveValue('');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
