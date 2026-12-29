import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';

// ------------------------------------------------------------------
// react-pdf uses DOMMatrix / canvas APIs not available in jsdom
// ------------------------------------------------------------------
vi.mock('react-pdf', () => ({
  Document: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Page: () => <div />,
  pdfjs: { version: '0', GlobalWorkerOptions: {} },
}));

// ------------------------------------------------------------------
// Mock context-based hooks so we don't need real providers
// ------------------------------------------------------------------
vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({
    user: { id: 'u1', organizationId: 'org-1', email: 'test@example.com', name: 'Test', organizations: [] },
    isLoading: false,
    error: null,
    orgsLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
    signInWithProvider: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    updatePassword: vi.fn(),
    switchOrganization: vi.fn(),
    createOrganization: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-songs', () => ({
  useSongs: () => ({
    songs: [],
    addSong: vi.fn(),
    updateSong: vi.fn(),
    deleteSong: vi.fn(),
    isLoading: false,
    error: null,
  }),
}));

const fileSlidesState = vi.hoisted(() => ({
  flattenedSlides: [] as Array<Record<string, unknown>>,
  isLoading: false,
}));

vi.mock('@/hooks/use-file-slides', () => ({
  useFileSlides: () => ({
    flattenedSlides: fileSlidesState.flattenedSlides,
    numPages: {},
    setNumPages: vi.fn(),
    isLoading: fileSlidesState.isLoading,
  }),
}));

vi.mock('@/hooks/use-settings', () => ({
  useSettings: () => ({
    settings: { oneTouchSongs: { songIds: [] } },
    updateSettings: vi.fn(),
    updateOneTouchSongs: vi.fn(),
    isLoading: false,
    error: null,
  }),
}));

// ------------------------------------------------------------------
// Mock the setlist API hooks
// ------------------------------------------------------------------

// song-great: key=E, keyedFiles has E → ready. Was played in G last time → heads-up "in G → now E"
// song-holy: no key → no-key blocker
// song-bethany: key=E, keyedFiles has E → ready. No past appearance → "New for the team"
// song-with: key=E, but keyedFiles only has G → wrong-key blocker "not in E"

vi.mock('@/api/setlists/get', () => ({
  useGetSetlist: () => ({
    data: {
      id: 'current',
      name: 'Sunday Service',
      date: '2026-05-24',
      description: '',
      location: '',
      createdAt: '',
      updatedAt: '',
      songs: [
        {
          id: 'sls-1',
          songId: 'song-great',
          order: 0,
          key: 'E',
          notes: '',
          sectionOrder: [],
          song: {
            id: 'song-great',
            title: 'Great Are You Lord',
            artist: 'All Sons',
            files: [],
            keyedFiles: {
              E: [{ id: 'f1', name: 'great-e.png', path: 'p1', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }],
            },
            defaultSectionOrder: [],
          },
        },
        {
          id: 'sls-2',
          songId: 'song-holy',
          order: 1,
          key: undefined,
          notes: '',
          sectionOrder: [],
          song: {
            id: 'song-holy',
            title: 'Holy Holy Holy',
            artist: 'Terry',
            files: [],
            keyedFiles: {},
            defaultSectionOrder: [],
          },
        },
        {
          id: 'sls-3',
          songId: 'song-bethany',
          order: 2,
          key: 'E',
          notes: '',
          sectionOrder: [],
          song: {
            id: 'song-bethany',
            title: 'Make Me a Bethany',
            artist: 'Jesus Image',
            files: [],
            keyedFiles: {
              E: [{ id: 'f2', name: 'bethany-e.png', path: 'p2', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }],
            },
            defaultSectionOrder: [],
          },
        },
        {
          id: 'sls-4',
          songId: 'song-with',
          order: 3,
          key: 'E',
          notes: '',
          sectionOrder: [],
          song: {
            id: 'song-with',
            title: 'Withholding Nothing',
            artist: 'William McDowell',
            files: [],
            keyedFiles: {
              G: [{ id: 'f3', name: 'with-g.png', path: 'p3', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }],
            },
            defaultSectionOrder: [],
          },
        },
      ],
    },
    isLoading: false,
    isError: false,
  }),
}));

vi.mock('@/api/setlists/list', () => ({
  useGetSetlistsByOrganization: () => ({
    // 3 past setlists → historicalCount=3 ≥ threshold → suppression disabled
    // past-1 has Great Are You Lord played in G → key-changed memo for sls-1
    // song-bethany has no past appearance → "New for the team" memo
    data: [
      {
        id: 'past-1',
        name: 'Past Service 1',
        date: '2026-04-12',
        description: '',
        location: '',
        createdAt: '',
        updatedAt: '',
        songs: [
          {
            id: 'past-sls-1',
            songId: 'song-great',
            order: 0,
            key: 'G',
            notes: '',
            sectionOrder: [],
            song: {
              id: 'song-great',
              title: 'Great Are You Lord',
              artist: 'All Sons',
              files: [],
              keyedFiles: {},
              defaultSectionOrder: [],
            },
          },
        ],
      },
      {
        id: 'past-2',
        name: 'Past Service 2',
        date: '2026-04-05',
        description: '',
        location: '',
        createdAt: '',
        updatedAt: '',
        songs: [],
      },
      {
        id: 'past-3',
        name: 'Past Service 3',
        date: '2026-03-29',
        description: '',
        location: '',
        createdAt: '',
        updatedAt: '',
        songs: [],
      },
    ],
    isLoading: false,
  }),
}));

// Mutation stubs — called by the page but don't need to do anything in tests
vi.mock('@/api/setlists/put', () => ({
  useUpdateSetlist: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
  useUpdateSetlistSong: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
  useUpdateSetlistSongs: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
}));

// ------------------------------------------------------------------
// Import the page under test (after all mocks are declared)
// ------------------------------------------------------------------
import { SetlistPage } from '@/pages/setlist/[id]';
import { renderWithRouter } from '../render-with-router';

function renderWithProviders() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderWithRouter(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <SetlistPage />
      </TooltipProvider>
    </QueryClientProvider>,
    { initialPath: '/setlist/current' }
  );
}

describe('SetlistPage Phase A', () => {
  it('renders 4 songs and reports 2 need attention', async () => {
    await renderWithProviders();
    // "4 songs" appears in both the heading area and the status strip — check that at least one is present
    const songCountEls = await screen.findAllByText(/4 songs/);
    expect(songCountEls.length).toBeGreaterThanOrEqual(1);
    // The "2 need attention" label appears in the status strip
    expect(screen.getByText(/2 need attention/i)).toBeInTheDocument();
  });

  it('renders blocker chips with their action verbs', async () => {
    await renderWithProviders();
    // song-holy has no key → "+ key" chip
    expect(await screen.findByRole('button', { name: /set a key/i })).toBeInTheDocument();
    // song-with has key E but only a G chart nobody read → "not in E" chip
    expect(screen.getByRole('button', { name: /chart can't be shown in e/i })).toBeInTheDocument();
  });

  it('renders heads-up memo for key change and for new-song', async () => {
    await renderWithProviders();
    // Great Are You Lord was played in G, now E → the memo names the old key
    expect(await screen.findByText(/^Last played .+, in G$/)).toBeInTheDocument();
    // Make Me a Bethany has no past appearance → "New for the team"
    expect(screen.getByText(/New for the team/)).toBeInTheDocument();
  });

  it('does not render the legacy "View files" toolbar button', async () => {
    await renderWithProviders();
    // Wait for the page to render song titles
    expect(await screen.findByText(/Great Are You Lord/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^view files$/i })).not.toBeInTheDocument();
  });

  describe('Open charts button', () => {
    const imageSlide = {
      id: 'f1',
      name: 'great-e.png',
      path: 'p1',
      url: 'https://example.test/great-e.png',
      type: 'image',
      key: 'p1',
      songTitle: 'Great Are You Lord',
      song_id: 'song-great',
    };

    beforeEach(() => {
      fileSlidesState.flattenedSlides = [];
      fileSlidesState.isLoading = false;
    });

    it('should stay disabled when ready rows exist but no slides resolved', async () => {
      await renderWithProviders();

      for (const button of await screen.findAllByRole('button', { name: /open charts/i })) {
        expect(button).toBeDisabled();
      }
    });

    it('should stay disabled while file slides are still loading', async () => {
      fileSlidesState.flattenedSlides = [imageSlide];
      fileSlidesState.isLoading = true;
      await renderWithProviders();

      for (const button of await screen.findAllByRole('button', { name: /open charts/i })) {
        expect(button).toBeDisabled();
      }
    });

    it('should enable once slides are loaded', async () => {
      fileSlidesState.flattenedSlides = [imageSlide];
      await renderWithProviders();

      for (const button of await screen.findAllByRole('button', { name: /open charts/i })) {
        expect(button).toBeEnabled();
      }
    });
  });
});
