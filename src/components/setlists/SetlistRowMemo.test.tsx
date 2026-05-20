import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SetlistRowMemo } from './SetlistRowMemo';

describe('SetlistRowMemo', () => {
  it('renders nothing for kind=none', () => {
    const { container } = render(<SetlistRowMemo memo={{ kind: 'none' }} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders neutral text with fg-dim styling', () => {
    render(<SetlistRowMemo memo={{ kind: 'neutral', text: 'Last Apr 12, in E' }} />);
    const el = screen.getByText('Last Apr 12, in E');
    expect(el.className).toMatch(/fg-dim/);
  });

  it('renders heads-up text with honey styling and a dot prefix', () => {
    render(
      <SetlistRowMemo memo={{ kind: 'headsup', variant: 'new-song', text: 'New for the team' }} />
    );
    const el = screen.getByText('New for the team');
    expect(el.parentElement?.className).toMatch(/honey|accent/);
    expect(el.parentElement?.querySelector('[aria-hidden]')).not.toBeNull();
  });
});
