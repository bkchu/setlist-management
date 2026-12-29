import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { KeyedSongFiles, Song, SongFile } from '@/types';
import type { ChartReading, ChartReadingSummary } from '@/types/chart-reading';

vi.mock('react-pdf', () => ({
  Document: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Page: () => <div />,
  pdfjs: { version: '0', GlobalWorkerOptions: {} },
}));

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ user: { id: 'u1', organizationId: 'org-1' } }),
}));

vi.mock('@/lib/storage', () => ({ uploadSongFile: vi.fn() }));

vi.mock('@/api/songs/files', () => ({
  useGetSignedSongFileUrls: ({ paths }: { paths: string[] }) => ({
    urlsByPath: Object.fromEntries(
      paths.map((path) => [path, `https://example.test/${path}`])
    ),
  }),
}));

const readings = new Map<string, ChartReading>();

vi.mock('@/api/chart-readings/get', () => ({
  useGetChartReadings: () => ({ readingsByFileId: readings, isPending: false, isError: false }),
}));

const readChart = vi.hoisted(() => vi.fn());
const setChartKey = vi.hoisted(() => vi.fn());

vi.mock('@/lib/chart-reading/read-chart', () => ({ hurryCharts: vi.fn(), readChart }));

vi.mock('@/api/chart-readings/put', () => ({
  useSetChartKey: () => ({ mutate: setChartKey, isPending: false }),
  useEditChartChords: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const inkSummaries = new Map<string, { strokeCount: number; setlistCount: number }>();

vi.mock('@/api/chart-ink/get', () => ({
  useGetChartInkSummary: ({ songFileId }: { songFileId?: string }) => ({
    data: songFileId ? inkSummaries.get(songFileId) : undefined,
  }),
}));

const markedFileIds = new Set<string>();

vi.mock('@/components/charts/ink/use-chart-ink', () => ({
  useFilesWithLastingInk: () => markedFileIds,
  useLastingMarkings: () => [],
}));

vi.mock('@/components/charts/ink/ink-markings', () => ({
  InkMarkings: () => null,
}));

vi.mock('@/components/songs/chart-markup-viewer', () => ({
  ChartMarkupViewer: ({
    file,
    onClose,
  }: {
    file: SongFile;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label={`Marking up ${file.name}`}>
      <button type="button" onClick={onClose}>
        Close viewer
      </button>
    </div>
  ),
}));

import { SongFileManager } from '@/components/songs/SongFileManager';

const SAVED_FILE_ID = '6982f653-c11f-4f58-a9fc-3cca9a523e7d';

const observedNodes: Element[] = [];

function makeFile(name: string): SongFile {
  return {
    id: name,
    name,
    path: `org-1/${name}`,
    type: 'image/png',
    size: 1,
    createdAt: '',
    updatedAt: '',
  };
}

function makeSong(keyedFiles: KeyedSongFiles, id = 'song-1'): Song {
  return {
    id,
    title: 'Test Song',
    artist: '',
    createdAt: '',
    updatedAt: '',
    keyedFiles,
  };
}

/** Picks an item from the menu of the only chart. */
async function pickFromMenu(name: string) {
  await userEvent.click(screen.getByRole('button', { name: /^More for/ }));
  await userEvent.click(await screen.findByRole('menuitem', { name }));
}

function renderManager(song: Song) {
  const queryClient = new QueryClient();

  return render(<SongFileManager song={song} onFilesChange={vi.fn()} />, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

/** Picks a key from the ones that stay away until someone wants another. */
function pickKey(key: string) {
  const list = screen.queryByRole('button', { name: 'Preview another key' });

  if (list) {
    fireEvent.click(list);
  }

  fireEvent.click(screen.getByRole('button', { name: key }));
}

describe('SongFileManager', () => {
  beforeEach(() => {
    readings.clear();
    readChart.mockReset().mockResolvedValue(undefined);
    setChartKey.mockReset();
    inkSummaries.clear();
    markedFileIds.clear();
    observedNodes.length = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(node: Element) {
          observedNodes.push(node);
        }
        unobserve() {}
        disconnect() {}
      }
    );
  });

  describe('list of charts', () => {
    it('should list the charts of every key, and those without one', () => {
      renderManager({
        ...makeSong({ G: [makeFile('g.png')], E: [makeFile('e.png')] }),
        files: [makeFile('new.png')],
      });

      expect(screen.getAllByTitle(/\.png$/).map((name) => name.textContent)).toEqual([
        'g',
        'e',
        'new',
      ]);
      expect(screen.getByText('No key')).toBeInTheDocument();
    });

    it('should leave out a file name that only repeats the song', () => {
      renderManager(makeSong({ G: [makeFile('test-song.png'), makeFile('Test Song v2.png')] }));

      expect(screen.queryByTitle('test-song.png')).not.toBeInTheDocument();
      expect(screen.getByTitle('Test Song v2.png')).toBeInTheDocument();
    });

    it('should open the first chart left once the open one is removed', () => {
      const { rerender } = renderManager(
        makeSong({ G: [makeFile('g.png')], E: [makeFile('e.png')] })
      );

      rerender(
        <SongFileManager song={makeSong({ E: [makeFile('e.png')] })} onFilesChange={vi.fn()} />
      );

      expect(screen.getByAltText('e.png')).toBeInTheDocument();
      expect(screen.queryByAltText('g.png')).not.toBeInTheDocument();
    });

    it('should offer an upload when the song has no charts', () => {
      renderManager(makeSong({}));

      expect(screen.getByText(/no charts yet/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Upload a PDF or photo' })).toBeInTheDocument();
    });
  });

  describe('chords', () => {
    function makeReadFile(reading?: Partial<ChartReadingSummary>): SongFile {
      return {
        ...makeFile('g.png'),
        id: SAVED_FILE_ID,
        reading: reading && {
          status: 'ready',
          key: 'G',
          unsureCount: 0,
          misprintCount: 0,
          ...reading,
        },
      };
    }

    function readChords() {
      readings.set(SAVED_FILE_ID, {
        songFileId: SAVED_FILE_ID,
        status: 'ready',
        unsureCount: 0,
        misprintCount: 0,
        pages: [
          {
            page: 1,
            chords: [
              {
                id: 'chord-1',
                chord: 'G/B',
                box: [10, 10, 40, 30],
                erase: [],
                isSure: true,
                paper: '#ffffff',
                ink: '#000000',
              },
            ],
          },
        ],
      });
    }

    it('should draw the chords in the key that is tapped, and go back to the page as uploaded', () => {
      readChords();
      renderManager(makeSong({ G: [makeReadFile({})] }));

      expect(screen.queryByText('A/C#')).not.toBeInTheDocument();

      expect(screen.getByText('Only you will see it.')).toBeInTheDocument();
      pickKey('A');
      expect(screen.getByText('A/C#')).toBeInTheDocument();
      expect(screen.getByText('Chart in G, shown in A')).toBeInTheDocument();
      expect(screen.getByText('Only you see it in A, until you leave this page.')).toBeInTheDocument();

      pickKey('G, the original key');
      expect(screen.queryByText('A/C#')).not.toBeInTheDocument();
      expect(screen.getByText('Chart in G')).toBeInTheDocument();
    });

    it('should move a chart with unsure chords, mark them, and offer to check them', () => {
      readChords();
      readings.get(SAVED_FILE_ID)!.pages[0].chords[0].isSure = false;
      renderManager(makeSong({ G: [makeReadFile({ status: 'review', unsureCount: 1 })] }));

      expect(screen.queryByRole('button', { name: 'Check it' })).not.toBeInTheDocument();
      pickKey('A');

      expect(screen.getByText('A/C#?')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Check it' })).toBeInTheDocument();
    });

    it('should name a chart by the key its chords are in, whatever it was saved under', () => {
      renderManager(makeSong({ G: [makeReadFile({ status: 'review', key: 'D' })] }));

      expect(screen.getByText('Chart in D')).toBeInTheDocument();
    });

    it('should read the open chart before anyone picks a key', async () => {
      const fileId = 'a1b0a0ae-0f6c-4d0e-9d0a-6a1f2f1c7b11';

      renderManager(makeSong({ G: [{ ...makeReadFile(), id: fileId }] }));

      await waitFor(() =>
        expect(readChart).toHaveBeenCalledWith(
          expect.objectContaining({ id: fileId }),
          expect.anything()
        )
      );
    });

    it('should offer another try when a chart could not be read', async () => {
      renderManager(makeSong({ G: [makeReadFile({ status: 'failed' })] }));

      expect(readChart).not.toHaveBeenCalled();
      pickKey('A');

      await waitFor(() => expect(readChart).toHaveBeenCalledTimes(1));
      fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(readChart).toHaveBeenCalledTimes(2));
    });

    it('should read an unread chart once when keys are tapped, and say it is changing', async () => {
      readChart.mockReturnValue(new Promise(() => undefined));
      renderManager(makeSong({ G: [makeReadFile()] }));

      pickKey('A');
      expect(await screen.findByText(/^Changing the chart to A/)).toBeInTheDocument();

      pickKey('D');
      expect(await screen.findByText(/^Changing the chart to D/)).toBeInTheDocument();
      expect(readChart).toHaveBeenCalledTimes(1);
    });

    it('should ask again before it keeps a key the chords do not look like', async () => {
      renderManager(makeSong({ E: [makeReadFile({ key: 'D', readKey: 'D' })] }));

      await pickFromMenu('Fix key');
      await userEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'E' })
      );

      expect(setChartKey).not.toHaveBeenCalled();
      expect(screen.getByText(/chords look written in D\. Keep E anyway\?/)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Keep E' }));

      expect(setChartKey).toHaveBeenCalledWith(
        { songFileId: SAVED_FILE_ID, musicalKey: 'E', isOverruling: true },
        expect.anything()
      );
    });

    it('should ask again when the chords turn up while the page key is being picked', async () => {
      const { rerender } = renderManager({
        ...makeSong({}),
        files: [makeReadFile({ status: 'sheet_music', key: undefined })],
      });

      await pickFromMenu('Set key');
      await screen.findByRole('dialog');
      rerender(
        <SongFileManager
          song={makeSong({ E: [makeReadFile({ key: 'E', readKey: 'E' })] })}
          onFilesChange={vi.fn()}
        />
      );
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'G' }));

      expect(setChartKey).not.toHaveBeenCalled();
      expect(screen.getByText(/Keep G anyway\?/)).toBeInTheDocument();
    });

    it('should not argue for a key that a person decided on against the chords', async () => {
      renderManager(makeSong({ G: [makeReadFile({ key: 'G', readKey: 'D' })] }));

      await pickFromMenu('Fix key');
      await userEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'D' })
      );

      expect(setChartKey).toHaveBeenCalledWith(
        { songFileId: SAVED_FILE_ID, musicalKey: 'D', isOverruling: false },
        expect.anything()
      );
    });

    it('should say why sheet music stays, and still let a person set its key', async () => {
      renderManager({ ...makeSong({}), files: [makeReadFile({ status: 'sheet_music', key: undefined })] });

      expect(
        screen.getByText("The app can't change printed notes to another key.")
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Preview another key' })).not.toBeInTheDocument();

      await pickFromMenu('Set key');
      await userEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'D' })
      );

      expect(setChartKey).toHaveBeenCalledWith(
        { songFileId: SAVED_FILE_ID, musicalKey: 'D', isOverruling: false },
        expect.anything()
      );
    });
  });

  describe('preview width observer', () => {
    it('should attach once the preview column mounts for a song that gains files', () => {
      const { rerender } = renderManager(makeSong({}));

      expect(observedNodes).toHaveLength(0);

      rerender(
        <SongFileManager
          song={makeSong({ G: [makeFile('g.png')] })}
          onFilesChange={vi.fn()}
        />
      );

      expect(observedNodes).toHaveLength(1);
      expect(observedNodes[0]).toContainElement(screen.getByTitle('g.png'));
    });
  });

  describe('deleting a chart', () => {
    it('should read as before when the file has no markings', async () => {
      inkSummaries.set(SAVED_FILE_ID, { strokeCount: 0, setlistCount: 0 });
      renderManager(makeSong({ G: [{ ...makeFile('g.png'), id: SAVED_FILE_ID }] }));

      await pickFromMenu('Remove chart');

      expect(await screen.findByRole('alertdialog')).toHaveTextContent(
        /^Remove this chart\?g\.png will be gone for everyone\. This can't be undone\.Cancel/
      );
    });

    it('should say that markings go with the file, and for how many setlists', async () => {
      inkSummaries.set(SAVED_FILE_ID, { strokeCount: 14, setlistCount: 2 });
      renderManager(makeSong({ G: [{ ...makeFile('g.png'), id: SAVED_FILE_ID }] }));

      await pickFromMenu('Remove chart');

      expect(await screen.findByRole('alertdialog')).toHaveTextContent(
        "This can't be undone. It has markings, including some for 2 setlists. They'll be deleted too."
      );
    });
  });

  describe('marking up a chart', () => {
    it('should open the viewer on that one chart and close it again', () => {
      renderManager(makeSong({ G: [makeFile('first.png'), makeFile('second.pdf')] }));

      fireEvent.click(screen.getAllByRole('button', { name: 'Mark up chart' })[1]);

      expect(
        screen.getByRole('dialog', { name: 'Marking up second.pdf' })
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Close viewer' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should show which file already has markings', () => {
      markedFileIds.add(SAVED_FILE_ID);
      renderManager(
        makeSong({ G: [{ ...makeFile('marked.png'), id: SAVED_FILE_ID }, makeFile('plain.png')] })
      );

      expect(screen.getAllByRole('button', { name: 'View markings' })).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: 'Mark up chart' })).toHaveLength(1);
    });

    it('should offer no mark up button for a file the viewer cannot show', () => {
      renderManager(makeSong({ G: [makeFile('lyrics.docx')] }));

      expect(screen.queryByRole('button', { name: 'Mark up chart' })).not.toBeInTheDocument();
    });
  });

  describe('chart swap', () => {
    it('should keep the outgoing chart until the incoming one loads, then promote it without remounting', () => {
      renderManager(makeSong({ G: [makeFile('g.png')], E: [makeFile('e.png')] }));

      const outgoingImage = screen.getByAltText('g.png');

      pickKey('E');

      const incomingImage = screen.getByAltText('e.png');

      expect(screen.getByAltText('g.png')).toBe(outgoingImage);
      expect(incomingImage.closest('.invisible')).not.toBeNull();

      fireEvent.load(incomingImage);

      expect(screen.queryByAltText('g.png')).not.toBeInTheDocument();
      expect(screen.getByAltText('e.png')).toBe(incomingImage);
      expect(incomingImage.closest('.invisible')).toBeNull();
    });
  });
});
