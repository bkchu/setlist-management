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

import { SongFileManager } from '@/components/songs/SongFileManager';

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
