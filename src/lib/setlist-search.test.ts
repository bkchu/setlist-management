import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { searchSetlists } from './setlist-search';

function makeSetlist(id: string, name: string, year: number, month: number, day: number) {
  return { id, name, date: new Date(year, month - 1, day).toISOString() };
}

const SETLISTS = [
  makeSetlist('eve', 'New Years Eve', 2026, 12, 31),
  makeSetlist('dec13', 'Sunday Worship 12/13/26', 2026, 12, 13),
  makeSetlist('joined', 'SundayWorship 11/15/2026', 2026, 11, 15),
  makeSetlist('friday', 'Conference Friday Evening', 2026, 10, 16),
  makeSetlist('wrongName', 'Sunday Worship 5/27/26', 2026, 9, 27),
  makeSetlist('jul6', 'Prayer Night', 2026, 7, 6),
  makeSetlist('jun7', 'Sunday Worship 06/07/2026', 2026, 6, 7),
  makeSetlist('mar20', 'Worship night', 2025, 3, 20),
];

function findIds(query: string): string[] {
  return searchSetlists(SETLISTS, query).entries.map((setlist) => setlist.id);
}

describe('searchSetlists', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should keep the given order instead of putting the best name first', () => {
    expect(findIds('worship')).toEqual(['dec13', 'joined', 'wrongName', 'jun7', 'mar20']);
  });

  it.each(['6/7', '06/07', '6/7/26', '6/7/2026', '6-7-26', 'june 7', 'jun 7 2026', 'sunday 6/7'])(
    'should find the June 7 service for "%s"',
    (query) => {
      expect(findIds(query)).toEqual(['jun7']);
    }
  );

  it.each(['12', '12/', '12/1', '12/13', '12/13/', '12/13/2', '12/13/20', '12/13/202', '12/13/2026'])(
    'should keep the December 13 service in the list while its date is typed as "%s"',
    (query) => {
      expect(findIds(query)).toContain('dec13');
    }
  );

  it.each(['0', '06', '06/', '06/0', '6/0', '6/07', '06/07/', '06/07/2', '06/07/2026'])(
    'should keep the June 7 service in the list while its date is typed as "%s"',
    (query) => {
      expect(findIds(query)).toContain('jun7');
      expect(searchSetlists([{ ...SETLISTS[6], name: 'Worship' }], query).entries).toHaveLength(1);
    }
  );

  it.each(['10:30', '10.30', '10.30am', 'service 10:30am'])(
    'should find a time in a name for "%s"',
    (query) => {
      const setlists = [makeSetlist('time', 'Service 10.30am', 2026, 1, 4)];

      expect(searchSetlists(setlists, query).entries).toEqual(setlists);
      expect(searchSetlists(setlists, query).foundByDateIds.size).toBe(0);
    }
  );

  it('should find a setlist by its real date and by a different date in its name', () => {
    expect(findIds('9/27')).toEqual(['wrongName']);
    expect(findIds('5/27')).toEqual(['wrongName']);
  });

  it('should read a short number as a day and only a longer one as a year', () => {
    expect(findIds('march 20')).toEqual(['mar20']);
    expect(findIds('20')).toEqual(['mar20']);
    expect(findIds('2025')).toEqual(['mar20']);
  });

  it('should find a setlist by the relative day its row shows', () => {
    expect(findIds('tomorrow')).toEqual(['eve']);
  });

  it('should tell which setlists only the date could find', () => {
    expect([...searchSetlists(SETLISTS, 'friday').foundByDateIds]).toEqual([]);
    expect([...searchSetlists(SETLISTS, 'december').foundByDateIds]).toEqual(['eve', 'dec13']);
    expect([...searchSetlists(SETLISTS, 'worship 2025').foundByDateIds]).toEqual(['mar20']);
    expect([...searchSetlists(SETLISTS, '').foundByDateIds]).toEqual([]);
  });

  it('should not call another date close when no setlist has the one typed', () => {
    expect(searchSetlists(SETLISTS, '12/2')).toEqual({
      entries: [],
      isClosestOnly: true,
      foundByDateIds: new Set(),
    });
  });

  it('should offer only close names when nothing matches', () => {
    const result = searchSetlists(SETLISTS, 'confrence');

    expect(result.isClosestOnly).toBe(true);
    expect(result.entries.map((setlist) => setlist.id)).toEqual(['friday']);
    expect(result.foundByDateIds.size).toBe(0);
  });
});
