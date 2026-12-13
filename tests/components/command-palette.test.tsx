import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';

const SONG_COUNT = 120;
const SETLIST_COUNT = 60;

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ user: { id: 'u1', organizationId: 'org-1' } }),
}));

vi.mock('@/hooks/use-songs', () => ({
  useSongs: () => ({
    songs: Array.from({ length: SONG_COUNT }, (_, index) => ({
      id: `song-${index}`,
      title: `Hymn ${index}`,
      artist: index === SONG_COUNT - 1 ? 'Sinach' : 'Traditional',
    })),
  }),
}));

vi.mock('@/api/setlists/list', () => ({
  useGetSetlistsByOrganization: () => ({
    data: Array.from({ length: SETLIST_COUNT }, (_, index) => ({
      id: `setlist-${index}`,
      name: index === SETLIST_COUNT - 1 ? 'Easter Sunrise' : `Service ${index}`,
      date: new Date(2026, 0, 1 + index, 9).toISOString(),
      songs: [],
    })),
  }),
}));

import { CommandPalette } from '@/components/layout/command-palette';

function LocationProbe() {
  const location = useLocation();

  return (
    <output data-testid="location">
      {location.pathname}|{JSON.stringify(location.state)}
    </output>
  );
}

function renderPalette(initialPath = '/settings') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <CommandPalette />
      <LocationProbe />
    </MemoryRouter>
  );
}

function openPalette(key = 'k') {
  fireEvent.keyDown(document, { key, ctrlKey: true });
}

describe('CommandPalette', () => {
  beforeAll(() => {
    // jsdom implements neither API, and cmdk calls both.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('should open on the shortcut when Caps Lock reports an uppercase key', async () => {
    renderPalette();
    openPalette('K');

    expect(await screen.findByPlaceholderText(/search setlists, songs/i)).toBeInTheDocument();
  });

  it('should render only the first 50 songs and 30 setlists before a query is typed', async () => {
    renderPalette();
    openPalette();

    expect(await screen.findByText('Hymn 49')).toBeInTheDocument();
    expect(screen.queryByText('Hymn 50')).not.toBeInTheDocument();
    expect(screen.getByText('Service 29')).toBeInTheDocument();
    expect(screen.queryByText('Service 30')).not.toBeInTheDocument();
  });

  it('should find a song and a setlist that sit beyond the render limit', async () => {
    const user = userEvent.setup();
    renderPalette();
    openPalette();

    const input = await screen.findByPlaceholderText(/search setlists, songs/i);

    await user.type(input, 'sinach');
    expect(await screen.findByText('Hymn 119')).toBeInTheDocument();
    expect(screen.queryByText('Hymn 0')).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'easter');
    expect(await screen.findByText('Easter Sunrise')).toBeInTheDocument();
    expect(screen.queryByText('Service 0')).not.toBeInTheDocument();
  });

  it('should filter the static actions by label and keyword', async () => {
    const user = userEvent.setup();
    renderPalette();
    openPalette();

    const input = await screen.findByPlaceholderText(/search setlists, songs/i);

    await user.type(input, 'preferences');

    expect(await screen.findByRole('option', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'New song' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Home' })).not.toBeInTheDocument();
  });

  it('should show the empty message when nothing matches', async () => {
    const user = userEvent.setup();
    renderPalette();
    openPalette();

    await user.type(await screen.findByPlaceholderText(/search setlists, songs/i), 'qqqqzzzz');

    expect(await screen.findByText('No matches.')).toBeInTheDocument();
  });

  it('should navigate to the setlists route with the open-new state for "New setlist"', async () => {
    const user = userEvent.setup();
    renderPalette('/settings');
    openPalette();

    await user.click(await screen.findByRole('option', { name: 'New setlist' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/setlists|{"openNew":true}');
  });

  it('should navigate to the songs route with the open-new state for "New song"', async () => {
    const user = userEvent.setup();
    renderPalette('/setlist/abc');
    openPalette();

    await user.click(await screen.findByRole('option', { name: 'New song' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/songs|{"openNew":true}');
  });

  it('should navigate without state for a plain navigation action', async () => {
    const user = userEvent.setup();
    renderPalette('/settings');
    openPalette();

    await user.click(await screen.findByRole('option', { name: 'Songs' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/songs|null');
  });
});
