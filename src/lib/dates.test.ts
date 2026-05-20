import { describe, it, expect } from 'vitest';
import { formatSetlistCountdown } from './dates';

describe('formatSetlistCountdown', () => {
  const now = new Date('2026-05-20T10:00:00');

  it('returns today when dates are same calendar day', () => {
    expect(formatSetlistCountdown(new Date('2026-05-20T18:30:00'), now)).toEqual({ kind: 'today' });
  });

  it('returns tomorrow when setlist is the next calendar day', () => {
    expect(formatSetlistCountdown(new Date('2026-05-21T08:00:00'), now)).toEqual({ kind: 'tomorrow' });
  });

  it('returns future with days and dayName for future dates', () => {
    const result = formatSetlistCountdown(new Date('2026-05-24T10:00:00'), now);
    expect(result).toEqual({ kind: 'future', days: 4, dayName: 'Sunday' });
  });

  it('returns past with absolute day count for past dates', () => {
    expect(formatSetlistCountdown(new Date('2026-05-13T10:00:00'), now)).toEqual({ kind: 'past', days: 7 });
  });

  it('crosses year boundary correctly', () => {
    const earlyJanNow = new Date('2026-01-05T10:00:00');
    const lateDecDate = new Date('2025-12-31T10:00:00');
    expect(formatSetlistCountdown(lateDecDate, earlyJanNow)).toEqual({ kind: 'past', days: 5 });
  });
});
