import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { KeyedSongFiles, Song, SongFile } from '@/types';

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
    musicalKey,
    onClose,
  }: {
    file: SongFile;
    musicalKey: string;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label={`Marking up ${file.name} in ${musicalKey}`}>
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

function renderManager(song: Song) {
  return render(<SongFileManager song={song} onFilesChange={vi.fn()} />);
}

describe('SongFileManager', () => {
  beforeEach(() => {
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

  describe('selected key', () => {
    it('should stay on the selected key after its last chart is removed', () => {
      const { rerender } = renderManager(
        makeSong({ G: [makeFile('g.png')], E: [makeFile('e.png')] })
      );

      expect(screen.getByRole('button', { name: /add for g/i })).toBeInTheDocument();

      rerender(
        <SongFileManager
          song={makeSong({ G: [], E: [makeFile('e.png')] })}
          onFilesChange={vi.fn()}
        />
      );

      expect(screen.getByRole('button', { name: /add for g/i })).toBeInTheDocument();
      expect(screen.getByText(/no files for g/i)).toBeInTheDocument();
    });

    it('should reset to the first key with files when the song changes', () => {
      const { rerender } = renderManager(makeSong({ G: [makeFile('g.png')] }));

      rerender(
        <SongFileManager
          song={makeSong({ E: [makeFile('e.png')] }, 'song-2')}
          onFilesChange={vi.fn()}
        />
      );

      expect(screen.getByRole('button', { name: /add for e/i })).toBeInTheDocument();
    });
  });

  describe('preview width observer', () => {
    it('should attach once the preview column mounts for a key that gains files', () => {
      const { rerender } = renderManager(makeSong({}));

      expect(observedNodes).toHaveLength(0);

      rerender(
        <SongFileManager
          song={makeSong({ G: [makeFile('g.png')] })}
          onFilesChange={vi.fn()}
        />
      );

      expect(observedNodes).toHaveLength(1);
      expect(observedNodes[0]).toContainElement(screen.getByText('g.png'));
    });
  });

  describe('deleting a chart', () => {
    it('should read as before when the file has no markings', () => {
      inkSummaries.set(SAVED_FILE_ID, { strokeCount: 0, setlistCount: 0 });
      renderManager(makeSong({ G: [{ ...makeFile('g.png'), id: SAVED_FILE_ID }] }));

      fireEvent.click(screen.getByRole('button', { name: 'Delete file' }));

      expect(screen.getByRole('alertdialog')).toHaveTextContent(
        /^Remove file\?Permanently delete g\.png from this song\. This cannot be undone\.Cancel/
      );
    });

    it('should say that markings go with the file, and for how many setlists', () => {
      inkSummaries.set(SAVED_FILE_ID, { strokeCount: 14, setlistCount: 2 });
      renderManager(makeSong({ G: [{ ...makeFile('g.png'), id: SAVED_FILE_ID }] }));

      fireEvent.click(screen.getByRole('button', { name: 'Delete file' }));

      expect(screen.getByRole('alertdialog')).toHaveTextContent(
        "This cannot be undone. It has markings, including some for 2 setlists. They'll be deleted too."
      );
    });
  });

  describe('marking up a chart', () => {
    it('should open the viewer on that one chart and close it again', () => {
      renderManager(makeSong({ G: [makeFile('first.png'), makeFile('second.pdf')] }));

      fireEvent.click(screen.getAllByRole('button', { name: 'Mark up file' })[1]);

      expect(
        screen.getByRole('dialog', { name: 'Marking up second.pdf in G' })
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
      expect(screen.getAllByRole('button', { name: 'Mark up file' })).toHaveLength(1);
    });

    it('should offer no mark up button for a file the viewer cannot show', () => {
      renderManager(makeSong({ G: [makeFile('lyrics.docx')] }));

      expect(screen.queryByRole('button', { name: 'Mark up file' })).not.toBeInTheDocument();
    });
  });

  describe('chart swap', () => {
    it('should keep the outgoing chart until the incoming one loads, then promote it without remounting', () => {
      renderManager(makeSong({ G: [makeFile('g.png')], E: [makeFile('e.png')] }));

      const outgoingImage = screen.getByAltText('g.png');

      fireEvent.click(screen.getByRole('button', { name: 'E, 1 chart' }));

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
