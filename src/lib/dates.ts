import { addDays, differenceInCalendarDays, format, isSameDay, isToday, isTomorrow, isYesterday } from 'date-fns';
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

/** Names a day next to today, or returns null for any other day. */
function formatRelativeDay(date: Date): string | null {
  if (isToday(date)) {
    return 'Today';
  }

  if (isTomorrow(date)) {
    return 'Tomorrow';
  }

  if (isYesterday(date)) {
    return 'Yesterday';
  }

  return null;
}

export { formatDayWithYear, formatRelativeDay, formatSetlistCountdown };
