import { describe, it, expect } from 'vitest';
import { pluralize } from './pluralize';

describe('pluralize', () => {
  it('should use the singular form for exactly one', () => {
    expect(pluralize(1, 'song')).toBe('1 song');
    expect(pluralize(1, 'day')).toBe('1 day');
  });

  it('should use the plural form for zero and for counts above one', () => {
    expect(pluralize(0, 'song')).toBe('0 songs');
    expect(pluralize(2, 'day')).toBe('2 days');
  });

  it('should use an explicit plural when one is given', () => {
    expect(pluralize(2, 'entry', 'entries')).toBe('2 entries');
    expect(pluralize(1, 'entry', 'entries')).toBe('1 entry');
  });
});
