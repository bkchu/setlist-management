import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Setlist } from '@/types';
import { renderWithRouter } from '../render-with-router';

vi.mock('@/components/setlists/setlist-form', () => ({
  SetlistForm: ({
    open,
    setlist,
    initialName,
  }: {
    open: boolean;
    setlist?: Setlist;
    initialName?: string;
  }) =>
    open ? (
      <div role="dialog" aria-label={setlist ? `Edit: ${setlist.name}` : `New: ${initialName}`} />
    ) : null,
}));

import { SetlistList } from '@/components/setlists/setlist-list';

function makeSetlist(id: string, name: string, date: Date): Setlist {
  return {
    id,
    name,
    date: date.toISOString(),
    songs: [],
    createdAt: '2025-01-01',
    updatedAt: '2025-01-01',
  };
}

const SETLISTS = [
  makeSetlist('s1', 'Prayer Night', new Date(2025, 2, 21)),
  makeSetlist('s2', 'Easter Service', new Date(2025, 3, 20)),
  makeSetlist('s3', 'Sunday Service', new Date(2025, 2, 16)),
];

function renderSetlistList(initialPath = '/setlists') {
  return renderWithRouter(
    <SetlistList
      setlists={SETLISTS}
      onAddSetlist={vi.fn()}
      onEditSetlist={vi.fn()}
      onDeleteSetlist={vi.fn()}
    />,
    { initialPath }
  );
}

function getField() {
  return screen.getByRole('searchbox', { name: 'Search setlists' });
}

function listSetlistLinks() {
  return screen
    .getAllByRole('link')
    .map((link) => link.getAttribute('href')?.replace('/setlist/', ''));
}

describe('SetlistList search', () => {
  it('should narrow the list newest first while typing and bring it back when cleared', async () => {
    const user = userEvent.setup();
    await renderSetlistList();

    await user.type(getField(), 'service');

    expect(listSetlistLinks()).toEqual(['s2', 's3']);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 3 setlists match');

    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(listSetlistLinks()).toEqual(['s2', 's1', 's3']);
    expect(getField()).toHaveFocus();
  });

  it('should find setlists by date and show the whole date of each result', async () => {
    const user = userEvent.setup();
    await renderSetlistList();

    expect(screen.queryByText('Fri, Mar 21, 2025')).not.toBeInTheDocument();

    await user.type(getField(), 'march');

    expect(listSetlistLinks()).toEqual(['s1', 's3']);
    expect(
      within(screen.getByRole('link', { name: /prayer night/i })).getAllByText('Fri, Mar 21, 2025')
    ).not.toHaveLength(0);
  });

  it('should keep the search in the address and start from it', async () => {
    const user = userEvent.setup();
    const { router } = await renderSetlistList('/setlists?q=service');

    expect(listSetlistLinks()).toEqual(['s2', 's3']);

    await user.type(getField(), ' easter');

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: 'service easter' });
    });
  });

  it('should offer to add what was typed when no setlist matches', async () => {
    const user = userEvent.setup();
    await renderSetlistList();

    await user.type(getField(), 'Youth Retreat');
    await user.click(screen.getByRole('button', { name: 'Add as a new setlist' }));

    expect(screen.getByRole('dialog', { name: 'New: Youth Retreat' })).toBeInTheDocument();
  });

  it('should open the edit form from a row without opening the setlist', async () => {
    const user = userEvent.setup();
    const { router } = await renderSetlistList();

    await user.click(screen.getByRole('button', { name: 'Actions for Easter Service' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Edit details' }));

    expect(await screen.findByRole('dialog', { name: 'Edit: Easter Service' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/setlists');
  });
});
