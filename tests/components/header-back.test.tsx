import { describe, expect, it } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Header } from '@/components/layout/header';
import { renderWithRouter } from '../render-with-router';

function renderHeader(initialPath: string) {
  return renderWithRouter(
    <Header title="Easter" back={{ to: '/setlists', label: 'Setlists' }} />,
    { initialPath }
  );
}

describe('Header back link', () => {
  it('should step back to the same search when the page was opened from its list', async () => {
    const user = userEvent.setup();
    const { router } = await renderHeader('/setlists?q=easter');

    await act(() =>
      router.navigate({ to: '/setlist/$id', params: { id: 's1' }, state: { fromList: true } })
    );
    await user.click(screen.getByRole('link', { name: 'Back to Setlists' }));

    await waitFor(() => {
      expect(router.state.location.href).toBe('/setlists?q=easter');
    });
  });

  it('should open the list when the page was opened from somewhere else', async () => {
    const user = userEvent.setup();
    const { router } = await renderHeader('/');

    await act(() => router.navigate({ to: '/setlist/$id', params: { id: 's1' } }));
    await user.click(screen.getByRole('link', { name: 'Back to Setlists' }));

    await waitFor(() => {
      expect(router.state.location.href).toBe('/setlists');
    });
  });
});
