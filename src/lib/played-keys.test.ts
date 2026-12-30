import { describe, expect, it } from 'vitest';
import { listPlayedKeys } from './played-keys';

const NOW = new Date('2026-12-30T12:00:00Z');

function makeEntry(key: string, playedAt: string) {
  return { id: playedAt, key, playedAt, setlistId: 's', setlistName: 'Sunday' };
}

describe('listPlayedKeys', () => {
  it('should list each key once with the last time it was played, the latest first', () => {
    const keyHistory = [
      makeEntry('D', '2026-08-02T05:00:00Z'),
      makeEntry('E', '2026-10-16T05:00:00Z'),
      makeEntry('D', '2026-08-09T05:00:00Z'),
      makeEntry('E', '2026-10-11T05:00:00Z'),
    ];

    expect(listPlayedKeys({ keyHistory }, NOW)).toEqual([
      { key: 'E', playedAt: '2026-10-16T05:00:00Z' },
      { key: 'D', playedAt: '2026-08-09T05:00:00Z' },
    ]);
  });

  it('should leave out setlists still to come and songs without a history', () => {
    expect(listPlayedKeys({ keyHistory: [makeEntry('G', '2026-12-31T06:00:00Z')] }, NOW)).toEqual([]);
    expect(listPlayedKeys({}, NOW)).toEqual([]);
  });
});
