import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SetlistRowMemo } from './SetlistRowMemo';

describe('SetlistRowMemo', () => {
  it('renders nothing for kind=none', () => {
    const { container } = render(<SetlistRowMemo memo={{ kind: 'none' }} />);
    expect(container.firstChild).toBeNull();
  });

  it.each([
    { kind: 'neutral', text: 'Last played Apr 12' },
    { kind: 'neutral', variant: 'new-song', text: 'New for the team' },
  ] as const)('should show "$text" quietly', (memo) => {
    render(<SetlistRowMemo memo={memo} />);
    expect(screen.getByText(memo.text).className).toMatch(/fg-muted/);
  });
});
