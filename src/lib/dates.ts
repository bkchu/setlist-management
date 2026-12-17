import { addDays, differenceInCalendarDays, format, isSameDay } from 'date-fns';
import type { CountdownLabel } from '@/types/setlist-readiness';

function formatSetlistCountdown(
  setlistDate: Date,
  now: Date
): CountdownLabel | null {
  if (!setlistDate || Number.isNaN(setlistDate.getTime())) {
    return null;
  }

  if (isSameDay(setlistDate, now)) {
    return { kind: 'today' };
  }

  if (isSameDay(setlistDate, addDays(now, 1))) {
    return { kind: 'tomorrow' };
  }

  const days = differenceInCalendarDays(setlistDate, now);

  if (days > 0) {
    return {
      kind: 'future',
      days,
      dayName: format(setlistDate, 'EEEE'),
    };
  }

  return { kind: 'past', days: Math.abs(days) };
}

/** Formats a day with the given pattern and adds the year when the date is not in the current year. */
function formatDayWithYear(date: Date, pattern: string, now: Date = new Date()): string {
  const withYear = date.getFullYear() === now.getFullYear() ? pattern : `${pattern}, yyyy`;

  return format(date, withYear);
}

export { formatDayWithYear, formatSetlistCountdown };
