# Setlist Phase A — Readiness, Memory, Time-shape — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the leader-facing readiness, memory, and time-shape layer on `setlist/[id]` as specified in `docs/superpowers/specs/2026-05-20-setlist-phase-a-design.md`.

**Architecture:** One memoized hook (`useSetlistReadiness`) derives all per-row state and a setlist summary from the current setlist plus historical org setlists. Three new presentational components render the strip, chip, and memo. Pure helpers in `src/lib/` make derivation unit-testable. No schema changes.

**Tech Stack:** React 18, TypeScript 5.5, Vite 5, `@tanstack/react-query`, `framer-motion`, `date-fns` 3, Tailwind. Tests via Vitest + React Testing Library + jsdom (added by Task 0).

**Branch strategy:** This plan is currently committed on branch `05-20-docs_superpowers_add_phase_a_setlist_readiness_design_spec`. Implementation starts by creating a child branch via `gt create` in Task 0. Subsequent tasks add commits with `gt modify -c -a -m "..."`. Per project convention, never use raw `git commit`/`git rebase` — use `gt` for commit/branch/rebase.

**Spec reference:** `docs/superpowers/specs/2026-05-20-setlist-phase-a-design.md` — read this first; this plan implements that spec verbatim.

---

## Pre-flight check

Before starting Task 0, confirm:

- You're on branch `05-20-docs_superpowers_add_phase_a_setlist_readiness_design_spec` (run `git branch --show-current`).
- Working tree may have other uncommitted changes — that's fine; they will be ignored by task commits (each task stages only its own files).
- `useGetSetlistsByOrganization(orgId?)` is confirmed to exist at `src/api/setlists/list.ts:20`. The plan uses it directly.
- `useAuth()` from `@/hooks/use-auth` provides `user.organizationId` (used elsewhere in the codebase; see `src/components/songs/SongFileManager.tsx:53`).

---

## Task 0 — Bootstrap testing infrastructure

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Create: `tests/setup.ts`
- Modify: `tsconfig.app.json` (extend `include`)
- Create branch: `setlist-phase-a-impl` (via `gt create`)

The project has no existing test runner. This task installs Vitest + React Testing Library + jsdom, wires the config, and adds an `npm test` script. All subsequent tasks rely on this.

- [ ] **Step 1: Install test dependencies**

Run:

```bash
npm install -D vitest@^2.1.0 @vitest/ui@^2.1.0 jsdom@^25.0.0 \
  @testing-library/react@^16.0.0 @testing-library/jest-dom@^6.5.0 \
  @testing-library/user-event@^14.5.2
```

Expected: installation completes; new entries appear in `package.json`'s `devDependencies`.

- [ ] **Step 2: Add test scripts to `package.json`**

Locate the `"scripts"` block in `package.json` and update it:

```json
"scripts": {
  "dev": "vite",
  "build": "tsc -b --noCheck && vite build",
  "preview": "vite preview",
  "lint": "eslint .",
  "test": "vitest",
  "test:run": "vitest run",
  "test:ui": "vitest --ui"
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    css: false,
    include: ['tests/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
  },
});
```

- [ ] **Step 4: Create `tests/setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});
```

- [ ] **Step 5: Extend `tsconfig.app.json` to include tests + vitest globals**

Open `tsconfig.app.json`. Add `"vitest/globals"` to `compilerOptions.types` (create the `types` array if absent), and ensure `include` covers the `tests` directory.

Example resulting top-level structure (merge into the existing file; do not overwrite unrelated fields):

```json
{
  "compilerOptions": {
    "types": ["vitest/globals"]
  },
  "include": ["src", "tests"]
}
```

- [ ] **Step 6: Create branch + verify Vitest boots**

```bash
gt create -m "chore(test): bootstrap vitest + testing-library + jsdom"
```

`gt create` will refuse if nothing is staged. Stage the changes first:

```bash
git add package.json package-lock.json vitest.config.ts tests/setup.ts tsconfig.app.json
gt create -m "chore(test): bootstrap vitest + testing-library + jsdom"
```

Then run the test runner to confirm it boots (it will report zero tests):

```bash
npm run test:run
```

Expected: Vitest reports "No test files found" (zero pass, zero fail). The runner is operational; tasks below will add the first tests.

---

## Task 1 — Create readiness types module

**Files:**
- Create: `src/types/setlist-readiness.ts`

The discriminated unions are the foundation; every later task imports from here.

- [ ] **Step 1: Create the types file**

```ts
// src/types/setlist-readiness.ts
import type { MusicalKey } from '@/types/song';

export type RowReadiness =
  | { kind: 'ready'; key: MusicalKey }
  | { kind: 'no-key' }
  | { kind: 'no-chart'; key: MusicalKey };

export type HeadsupVariant = 'key-changed' | 'new-song';

export type RowMemo =
  | { kind: 'none' }
  | { kind: 'neutral'; text: string }
  | { kind: 'headsup'; variant: HeadsupVariant; text: string };

export interface RowState {
  readiness: RowReadiness;
  memo: RowMemo;
}

export type CountdownLabel =
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'future'; days: number; dayName: string }
  | { kind: 'past'; days: number };

export interface SetlistSummary {
  songCount: number;
  needsAttention: number;
  countdown: CountdownLabel | null;
}

export interface SetlistAppearance {
  setlistId: string;
  date: Date;
  key: MusicalKey | null;
}

export interface ReadinessResult {
  rowsBySetlistSongId: ReadonlyMap<string, RowState>;
  summary: SetlistSummary;
}
```

- [ ] **Step 2: Verify typechecks**

Run:

```bash
npx tsc -p tsconfig.app.json --noEmit
```

Expected: no NEW errors in `src/types/setlist-readiness.ts` (pre-existing errors elsewhere are not introduced by this change).

- [ ] **Step 3: Commit**

```bash
git add src/types/setlist-readiness.ts
gt modify -c -m "feat(setlist): add readiness type definitions"
```

---

## Task 2 — Pure helper: `computeRowReadiness`

**Files:**
- Create: `src/lib/setlist-readiness.ts`
- Create: `src/lib/setlist-readiness.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/setlist-readiness.test.ts
import { describe, it, expect } from 'vitest';
import { computeRowReadiness } from './setlist-readiness';
import type { SetlistSong } from '@/types/song';

function makeSetlistSong(overrides: Partial<SetlistSong>): SetlistSong {
  return {
    id: 'sls-1',
    songId: 'song-1',
    order: 0,
    key: undefined,
    notes: '',
    sectionOrder: [],
    song: {
      id: 'song-1',
      title: 'Test Song',
      artist: '',
      files: [],
      keyedFiles: {},
      defaultSectionOrder: [],
    } as SetlistSong['song'],
    ...overrides,
  } as SetlistSong;
}

describe('computeRowReadiness', () => {
  it('returns no-key when key is missing', () => {
    const result = computeRowReadiness(makeSetlistSong({ key: undefined }));
    expect(result).toEqual({ kind: 'no-key' });
  });

  it('returns no-chart when key is set but no files exist for that key', () => {
    const result = computeRowReadiness(
      makeSetlistSong({
        key: 'E',
        song: {
          ...makeSetlistSong({}).song,
          keyedFiles: { G: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
        } as SetlistSong['song'],
      })
    );
    expect(result).toEqual({ kind: 'no-chart', key: 'E' });
  });

  it('returns ready when key is set and at least one file exists for that key', () => {
    const result = computeRowReadiness(
      makeSetlistSong({
        key: 'E',
        song: {
          ...makeSetlistSong({}).song,
          keyedFiles: { E: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
        } as SetlistSong['song'],
      })
    );
    expect(result).toEqual({ kind: 'ready', key: 'E' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: FAIL. Module `./setlist-readiness` not found / export missing.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/setlist-readiness.ts
import type { MusicalKey, SetlistSong } from '@/types/song';
import type { RowReadiness } from '@/types/setlist-readiness';

export function computeRowReadiness(setlistSong: SetlistSong): RowReadiness {
  const key = setlistSong.key;

  if (!key) {
    return { kind: 'no-key' };
  }

  const keyedFiles = setlistSong.song.keyedFiles?.[key as MusicalKey];

  if (!keyedFiles || keyedFiles.length === 0) {
    return { kind: 'no-chart', key: key as MusicalKey };
  }

  return { kind: 'ready', key: key as MusicalKey };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: PASS. All 3 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/setlist-readiness.ts src/lib/setlist-readiness.test.ts
gt modify -c -m "feat(setlist): add computeRowReadiness helper"
```

---

## Task 3 — Pure helper: `buildAppearanceIndex`

**Files:**
- Modify: `src/lib/setlist-readiness.ts`
- Modify: `src/lib/setlist-readiness.test.ts`

- [ ] **Step 1: Write the failing tests (append to existing test file)**

Append to `src/lib/setlist-readiness.test.ts`:

```ts
import { buildAppearanceIndex } from './setlist-readiness';
import type { Setlist } from '@/types/setlist';

function makeSetlist(overrides: Partial<Setlist> & Pick<Setlist, 'id' | 'date'>): Setlist {
  return {
    name: 'Test',
    description: '',
    location: '',
    createdAt: '',
    updatedAt: '',
    songs: [],
    ...overrides,
  } as Setlist;
}

describe('buildAppearanceIndex', () => {
  const currentId = 'current';
  const currentDate = new Date('2026-05-24');

  it('excludes the current setlist by id', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: currentId,
        date: '2026-05-24',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('excludes setlists dated at or after the current setlist', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'future',
        date: '2026-06-01',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
      makeSetlist({
        id: 'same-day',
        date: '2026-05-24',
        songs: [{ id: 'b', songId: 'song-1', order: 0, key: 'A', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('sorts appearances by date descending so [0] is most recent', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'old',
        date: '2026-04-12',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
      makeSetlist({
        id: 'recent',
        date: '2026-05-10',
        songs: [{ id: 'b', songId: 'song-1', order: 0, key: 'E', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    const appearances = index.get('song-1') ?? [];
    expect(appearances).toHaveLength(2);
    expect(appearances[0].setlistId).toBe('recent');
    expect(appearances[0].key).toBe('E');
    expect(appearances[1].setlistId).toBe('old');
  });

  it('preserves null keys when past appearance had no key', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'old',
        date: '2026-04-12',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: undefined, notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.get('song-1')?.[0].key).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify the new ones fail**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: FAIL on the 4 `buildAppearanceIndex` cases (export missing). Prior 3 tests still pass.

- [ ] **Step 3: Implement (append to `src/lib/setlist-readiness.ts`)**

```ts
import type { Setlist } from '@/types/setlist';
import type { SetlistAppearance } from '@/types/setlist-readiness';

export function buildAppearanceIndex(
  setlists: readonly Setlist[],
  currentSetlistId: string,
  currentSetlistDate: Date
): ReadonlyMap<string, SetlistAppearance[]> {
  const index = new Map<string, SetlistAppearance[]>();

  for (const setlist of setlists) {
    if (setlist.id === currentSetlistId) {
      continue;
    }

    const setlistDate = new Date(setlist.date);

    if (setlistDate >= currentSetlistDate) {
      continue;
    }

    for (const setlistSong of setlist.songs ?? []) {
      const existing = index.get(setlistSong.songId) ?? [];

      existing.push({
        setlistId: setlist.id,
        date: setlistDate,
        key: setlistSong.key ?? null,
      });

      index.set(setlistSong.songId, existing);
    }
  }

  for (const appearances of index.values()) {
    appearances.sort((left, right) => right.date.getTime() - left.date.getTime());
  }

  return index;
}
```

- [ ] **Step 4: Run tests to verify all pass**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: PASS. All 7 tests green (3 from Task 2 + 4 new).

- [ ] **Step 5: Commit**

```bash
git add src/lib/setlist-readiness.ts src/lib/setlist-readiness.test.ts
gt modify -c -m "feat(setlist): add buildAppearanceIndex helper"
```

---

## Task 4 — Pure helper: `formatMemoDate`

**Files:**
- Modify: `src/lib/setlist-readiness.ts`
- Modify: `src/lib/setlist-readiness.test.ts`

- [ ] **Step 1: Append the failing tests**

Append to `src/lib/setlist-readiness.test.ts`:

```ts
import { formatMemoDate } from './setlist-readiness';

describe('formatMemoDate', () => {
  it('formats same-year date as "MMM d"', () => {
    const date = new Date('2026-04-12');
    const now = new Date('2026-05-20');
    expect(formatMemoDate(date, now)).toBe('Apr 12');
  });

  it('formats prior-year date as "MMM d, yyyy"', () => {
    const date = new Date('2025-11-30');
    const now = new Date('2026-05-20');
    expect(formatMemoDate(date, now)).toBe('Nov 30, 2025');
  });
});
```

- [ ] **Step 2: Run tests, verify the 2 new fail**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: FAIL on `formatMemoDate` tests (export missing).

- [ ] **Step 3: Implement (append)**

Append to `src/lib/setlist-readiness.ts`:

```ts
import { format } from 'date-fns';

export function formatMemoDate(date: Date, now: Date): string {
  if (date.getFullYear() === now.getFullYear()) {
    return format(date, 'MMM d');
  }

  return format(date, 'MMM d, yyyy');
}
```

- [ ] **Step 4: Run tests, verify all pass**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: PASS. All 9 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/setlist-readiness.ts src/lib/setlist-readiness.test.ts
gt modify -c -m "feat(setlist): add formatMemoDate helper"
```

---

## Task 5 — Pure helper: `computeRowMemo`

**Files:**
- Modify: `src/lib/setlist-readiness.ts`
- Modify: `src/lib/setlist-readiness.test.ts`

- [ ] **Step 1: Append the failing tests**

```ts
import { computeRowMemo } from './setlist-readiness';
import type { SetlistAppearance } from '@/types/setlist-readiness';

describe('computeRowMemo', () => {
  const now = new Date('2026-05-20');

  it('returns new-song heads-up when there are no appearances', () => {
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), [], now);
    expect(memo).toEqual({ kind: 'headsup', variant: 'new-song', text: 'New for the team' });
  });

  it('returns key-changed heads-up when most recent appearance had a different key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date('2026-04-12'), key: 'G' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({
      kind: 'headsup',
      variant: 'key-changed',
      text: 'Last Apr 12, in G → now E',
    });
  });

  it('returns neutral memo when most recent appearance had the same key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date('2026-04-12'), key: 'E' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({ kind: 'neutral', text: 'Last Apr 12, in E' });
  });

  it('returns neutral memo without key when past appearance had no key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date('2026-04-12'), key: null },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({ kind: 'neutral', text: 'Last Apr 12' });
  });

  it('uses the most recent appearance when multiple exist', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 'recent', date: new Date('2026-05-10'), key: 'A' },
      { setlistId: 'old', date: new Date('2026-04-12'), key: 'G' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo.kind).toBe('headsup');
    if (memo.kind === 'headsup') {
      expect(memo.text).toContain('May 10');
      expect(memo.text).toContain('A');
    }
  });
});
```

- [ ] **Step 2: Run tests, verify 5 new fail**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: FAIL on `computeRowMemo` tests.

- [ ] **Step 3: Implement (append)**

```ts
import type { SetlistSong } from '@/types/song';
import type { RowMemo, SetlistAppearance } from '@/types/setlist-readiness';

export function computeRowMemo(
  setlistSong: SetlistSong,
  appearances: readonly SetlistAppearance[],
  now: Date
): RowMemo {
  if (appearances.length === 0) {
    return { kind: 'headsup', variant: 'new-song', text: 'New for the team' };
  }

  const lastAppearance = appearances[0];
  const lastKey = lastAppearance.key;
  const currentKey = setlistSong.key;
  const dateLabel = formatMemoDate(lastAppearance.date, now);

  if (currentKey && lastKey && currentKey !== lastKey) {
    return {
      kind: 'headsup',
      variant: 'key-changed',
      text: `Last ${dateLabel}, in ${lastKey} → now ${currentKey}`,
    };
  }

  if (!lastKey) {
    return { kind: 'neutral', text: `Last ${dateLabel}` };
  }

  return { kind: 'neutral', text: `Last ${dateLabel}, in ${lastKey}` };
}
```

Note: `→` is the right-arrow `→`. Using the escape avoids any source-encoding ambiguity.

- [ ] **Step 4: Run tests, verify all pass**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: PASS. All 14 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/setlist-readiness.ts src/lib/setlist-readiness.test.ts
gt modify -c -m "feat(setlist): add computeRowMemo helper"
```

---

## Task 6 — Pure helper: `applyAllNewSuppression`

**Files:**
- Modify: `src/lib/setlist-readiness.ts`
- Modify: `src/lib/setlist-readiness.test.ts`

When the org has fewer than 3 prior setlists AND every row in the current setlist is `new-song`, suppress the new-song heads-up so the page reads calm on a fresh account.

- [ ] **Step 1: Append the failing tests**

```ts
import { applyAllNewSuppression } from './setlist-readiness';
import type { RowMemo } from '@/types/setlist-readiness';

describe('applyAllNewSuppression', () => {
  const newSong: RowMemo = { kind: 'headsup', variant: 'new-song', text: 'New for the team' };
  const keyChanged: RowMemo = { kind: 'headsup', variant: 'key-changed', text: 'Last Apr 12, in G → now E' };
  const neutral: RowMemo = { kind: 'neutral', text: 'Last Apr 12, in E' };

  it('suppresses every new-song memo when historicalCount < 3 and all memos are new-song', () => {
    const memos = [newSong, newSong, newSong];
    const result = applyAllNewSuppression(memos, 0);
    expect(result.every((memo) => memo.kind === 'none')).toBe(true);
  });

  it('does not suppress when historicalCount >= 3 even if all memos are new-song', () => {
    const memos = [newSong, newSong];
    const result = applyAllNewSuppression(memos, 3);
    expect(result).toEqual(memos);
  });

  it('does not suppress when memos include non-new-song variants', () => {
    const memos = [newSong, keyChanged];
    const result = applyAllNewSuppression(memos, 0);
    expect(result).toEqual(memos);
  });

  it('does not suppress when memos include neutral variants', () => {
    const memos = [newSong, neutral];
    const result = applyAllNewSuppression(memos, 0);
    expect(result).toEqual(memos);
  });

  it('handles empty memos array', () => {
    expect(applyAllNewSuppression([], 0)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests, verify 5 new fail**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: FAIL on `applyAllNewSuppression`.

- [ ] **Step 3: Implement (append)**

```ts
const HISTORICAL_THRESHOLD = 3;

export function applyAllNewSuppression(
  memos: readonly RowMemo[],
  historicalSetlistCount: number
): readonly RowMemo[] {
  if (historicalSetlistCount >= HISTORICAL_THRESHOLD) {
    return memos;
  }

  if (memos.length === 0) {
    return memos;
  }

  const allAreNewSong = memos.every(
    (memo) => memo.kind === 'headsup' && memo.variant === 'new-song'
  );

  if (!allAreNewSong) {
    return memos;
  }

  return memos.map(() => ({ kind: 'none' as const }));
}
```

- [ ] **Step 4: Run tests, verify all pass**

```bash
npx vitest run src/lib/setlist-readiness.test.ts
```

Expected: PASS. All 19 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/setlist-readiness.ts src/lib/setlist-readiness.test.ts
gt modify -c -m "feat(setlist): add applyAllNewSuppression helper"
```

---

## Task 7 — Countdown helper: `formatSetlistCountdown`

**Files:**
- Create: `src/lib/dates.ts`
- Create: `src/lib/dates.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/dates.test.ts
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
```

- [ ] **Step 2: Run, verify fail**

```bash
npx vitest run src/lib/dates.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// src/lib/dates.ts
import { addDays, differenceInCalendarDays, format, isSameDay } from 'date-fns';
import type { CountdownLabel } from '@/types/setlist-readiness';

export function formatSetlistCountdown(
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
```

- [ ] **Step 4: Run, verify pass**

```bash
npx vitest run src/lib/dates.test.ts
```

Expected: PASS. All 5 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dates.ts src/lib/dates.test.ts
gt modify -c -m "feat(dates): add formatSetlistCountdown helper"
```

---

## Task 8 — `useSetlistReadiness` hook

**Files:**
- Create: `src/hooks/useSetlistReadiness.ts`

This hook orchestrates the helpers. Pure helpers already have their own tests; the hook itself is thin (memoization + glue) and is exercised by the integration test in Task 14. No dedicated hook test in Phase A.

- [ ] **Step 1: Inspect the org-wide setlists hook signature**

Open `src/api/setlists/list.ts:20` and read the `useGetSetlistsByOrganization` signature plus its return shape. The hook returns react-query's standard result; the `.data` field carries `Setlist[]`. The argument is `orgId?: string`.

- [ ] **Step 2: Implement the hook**

```ts
// src/hooks/useSetlistReadiness.ts
import { useMemo } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useGetSetlistsByOrganization } from '@/api/setlists/list';
import {
  applyAllNewSuppression,
  buildAppearanceIndex,
  computeRowMemo,
  computeRowReadiness,
} from '@/lib/setlist-readiness';
import { formatSetlistCountdown } from '@/lib/dates';
import type { Setlist } from '@/types/setlist';
import type { ReadinessResult, RowMemo, RowState } from '@/types/setlist-readiness';

export function useSetlistReadiness(setlist: Setlist): ReadinessResult {
  const { user } = useAuth();
  const organizationId = user?.organizationId;
  const { data: historicalSetlists } = useGetSetlistsByOrganization(organizationId);

  const setlistDate = useMemo(() => new Date(setlist.date), [setlist.date]);

  const appearanceIndex = useMemo(() => {
    if (!historicalSetlists) {
      return new Map<string, never>();
    }

    return buildAppearanceIndex(historicalSetlists, setlist.id, setlistDate);
  }, [historicalSetlists, setlist.id, setlistDate]);

  const result = useMemo<ReadinessResult>(() => {
    const now = new Date();
    const songs = setlist.songs ?? [];

    const rawMemos: RowMemo[] = songs.map((setlistSong) => {
      const appearances = appearanceIndex.get(setlistSong.songId) ?? [];
      return computeRowMemo(setlistSong, appearances, now);
    });

    const historicalCount = historicalSetlists?.length ?? 0;
    const finalMemos = applyAllNewSuppression(rawMemos, historicalCount);

    const rows = new Map<string, RowState>();
    let needsAttention = 0;

    songs.forEach((setlistSong, index) => {
      const readiness = computeRowReadiness(setlistSong);

      if (readiness.kind !== 'ready') {
        needsAttention += 1;
      }

      const memo = readiness.kind === 'ready'
        ? finalMemos[index]
        : { kind: 'none' as const };

      rows.set(setlistSong.id, { readiness, memo });
    });

    return {
      rowsBySetlistSongId: rows,
      summary: {
        songCount: songs.length,
        needsAttention,
        countdown: formatSetlistCountdown(setlistDate, now),
      },
    };
  }, [setlist.songs, appearanceIndex, historicalSetlists, setlistDate]);

  return result;
}
```

Notes for the implementing engineer:
- The blocker row suppresses the memo by overriding to `{ kind: 'none' }` after `applyAllNewSuppression`. This matches the spec rule "blocker row suppresses memory sub-line."
- `historicalSetlists` may be `undefined` during the initial query load. The hook gracefully returns empty index + zero historicalCount; once the query resolves, memoization picks up the new value.

- [ ] **Step 3: Verify typechecks**

```bash
npx tsc -p tsconfig.app.json --noEmit
```

Expected: no new errors in the new file.

- [ ] **Step 4: Commit**

```bash
git add src/hooks/useSetlistReadiness.ts
gt modify -c -m "feat(setlist): add useSetlistReadiness hook"
```

---

## Task 9 — `SetlistRowChip` component

**Files:**
- Create: `src/components/setlists/SetlistRowChip.tsx`
- Create: `src/components/setlists/SetlistRowChip.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
// src/components/setlists/SetlistRowChip.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SetlistRowChip } from './SetlistRowChip';

describe('SetlistRowChip', () => {
  it('renders the key letter when readiness is ready', () => {
    render(<SetlistRowChip state={{ kind: 'ready', key: 'E' }} onResolveBlocker={vi.fn()} />);
    expect(screen.getByText('E')).toBeInTheDocument();
  });

  it('renders "+ key" chip when readiness is no-key, with button role and aria-label', async () => {
    const onResolve = vi.fn();
    render(<SetlistRowChip state={{ kind: 'no-key' }} onResolveBlocker={onResolve} />);

    const chip = screen.getByRole('button', { name: /add a key/i });
    expect(chip).toHaveTextContent('+');
    expect(chip).toHaveTextContent('key');

    await userEvent.click(chip);
    expect(onResolve).toHaveBeenCalledWith('pick-key');
  });

  it('renders "no chart" chip when readiness is no-chart, with button role and aria-label that includes the key', async () => {
    const onResolve = vi.fn();
    render(<SetlistRowChip state={{ kind: 'no-chart', key: 'E' }} onResolveBlocker={onResolve} />);

    const chip = screen.getByRole('button', { name: /add a chart for e/i });
    expect(chip).toHaveTextContent('no chart');

    await userEvent.click(chip);
    expect(onResolve).toHaveBeenCalledWith('add-chart');
  });

  it('does not render ready chip as a button', () => {
    render(<SetlistRowChip state={{ kind: 'ready', key: 'E' }} onResolveBlocker={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run, verify fail**

```bash
npx vitest run src/components/setlists/SetlistRowChip.test.tsx
```

Expected: FAIL — component not found.

- [ ] **Step 3: Implement**

```tsx
// src/components/setlists/SetlistRowChip.tsx
import { cn } from '@/lib/utils';
import type { RowReadiness } from '@/types/setlist-readiness';

interface SetlistRowChipProps {
  state: RowReadiness;
  onResolveBlocker: (target: 'pick-key' | 'add-chart') => void;
}

const READY_BASE =
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-label';

const BLOCKER_BASE =
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-label ' +
  'border-destructive text-destructive hover:bg-destructive-soft ' +
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-destructive focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base ' +
  'transition-colors duration-fast ease-out-quart';

export function SetlistRowChip({
  state,
  onResolveBlocker,
}: SetlistRowChipProps): JSX.Element {
  if (state.kind === 'ready') {
    return (
      <span className={cn(READY_BASE, 'border-hairline text-fg')}>
        {state.key}
      </span>
    );
  }

  if (state.kind === 'no-key') {
    return (
      <button
        type="button"
        className={BLOCKER_BASE}
        onClick={() => onResolveBlocker('pick-key')}
        aria-label="Add a key for this song"
      >
        <span aria-hidden>+</span>
        <span>key</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={BLOCKER_BASE}
      onClick={() => onResolveBlocker('add-chart')}
      aria-label={`Add a chart for ${state.key}`}
    >
      no chart
    </button>
  );
}
```

Notes for the implementing engineer:
- The chip's Tailwind classes assume tokens used elsewhere in the codebase (`border-destructive`, `text-destructive`, `bg-destructive-soft`, `border-hairline`, `text-fg`, `text-label`, `font-mono`, `duration-fast`, `ease-out-quart`). Confirm each token is defined in `tailwind.config.js`. If any token name differs in this codebase, adjust to the project's actual token names (do not introduce raw colors).
- The button hitbox is currently the chip's visible bounds. The spec calls for ≥30px touch target. If on inspection the visual chip is smaller than 30px tall, wrap the button with `p-1` (or equivalent) inside an outer container OR add `min-h-[30px]` to the button element. Resolve this during integration (Task 12) when the chip is actually placed in the row.

- [ ] **Step 4: Run, verify pass**

```bash
npx vitest run src/components/setlists/SetlistRowChip.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/setlists/SetlistRowChip.tsx src/components/setlists/SetlistRowChip.test.tsx
gt modify -c -m "feat(setlist): add SetlistRowChip component"
```

---

## Task 10 — `SetlistRowMemo` component

**Files:**
- Create: `src/components/setlists/SetlistRowMemo.tsx`
- Create: `src/components/setlists/SetlistRowMemo.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
// src/components/setlists/SetlistRowMemo.test.tsx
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
```

- [ ] **Step 2: Run, verify fail**

```bash
npx vitest run src/components/setlists/SetlistRowMemo.test.tsx
```

Expected: FAIL.

- [ ] **Step 3: Implement**

```tsx
// src/components/setlists/SetlistRowMemo.tsx
import { cn } from '@/lib/utils';
import type { RowMemo } from '@/types/setlist-readiness';

interface SetlistRowMemoProps {
  memo: RowMemo;
}

export function SetlistRowMemo({ memo }: SetlistRowMemoProps): JSX.Element | null {
  if (memo.kind === 'none') {
    return null;
  }

  if (memo.kind === 'neutral') {
    return (
      <span className={cn('block font-mono text-label text-fg-dim mt-0.5')}>
        {memo.text}
      </span>
    );
  }

  return (
    <span className={cn('flex items-center gap-1.5 font-mono text-label text-honey mt-0.5')}>
      <span
        aria-hidden
        className="inline-block w-1 h-1 rounded-full bg-honey"
      />
      <span>{memo.text}</span>
    </span>
  );
}
```

Token caveat (same as Task 9): adjust `text-honey`, `bg-honey`, `text-fg-dim`, `font-mono`, `text-label` if the codebase uses different token names. Do not introduce raw colors.

- [ ] **Step 4: Run, verify pass**

```bash
npx vitest run src/components/setlists/SetlistRowMemo.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/setlists/SetlistRowMemo.tsx src/components/setlists/SetlistRowMemo.test.tsx
gt modify -c -m "feat(setlist): add SetlistRowMemo component"
```

---

## Task 11 — `SetlistStatusStrip` component

**Files:**
- Create: `src/components/setlists/SetlistStatusStrip.tsx`
- Create: `src/components/setlists/SetlistStatusStrip.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
// src/components/setlists/SetlistStatusStrip.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SetlistStatusStrip } from './SetlistStatusStrip';

describe('SetlistStatusStrip', () => {
  it('renders song count', () => {
    render(
      <SetlistStatusStrip
        summary={{
          songCount: 8,
          needsAttention: 0,
          countdown: { kind: 'future', days: 4, dayName: 'Sunday' },
        }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    expect(screen.getByText(/8 songs/)).toBeInTheDocument();
  });

  it('omits the attention segment when needsAttention is 0', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    expect(screen.queryByText(/need attention/i)).not.toBeInTheDocument();
  });

  it('shows attention count in destructive styling when > 0', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 2, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled={false}
      />
    );
    const el = screen.getByText(/2 need attention/i);
    expect(el.className).toMatch(/destructive/);
  });

  it('disables the rehearsal button when rehearsalDisabled is true', () => {
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, countdown: null }}
        onOpenRehearsal={vi.fn()}
        rehearsalDisabled
      />
    );
    expect(screen.getByRole('button', { name: /open rehearsal/i })).toBeDisabled();
  });

  it('invokes onOpenRehearsal when the button is clicked', async () => {
    const onOpen = vi.fn();
    render(
      <SetlistStatusStrip
        summary={{ songCount: 8, needsAttention: 0, countdown: null }}
        onOpenRehearsal={onOpen}
        rehearsalDisabled={false}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /open rehearsal/i }));
    expect(onOpen).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run, verify fail**

```bash
npx vitest run src/components/setlists/SetlistStatusStrip.test.tsx
```

Expected: FAIL.

- [ ] **Step 3: Implement**

```tsx
// src/components/setlists/SetlistStatusStrip.tsx
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { SetlistSummary } from '@/types/setlist-readiness';

interface SetlistStatusStripProps {
  summary: SetlistSummary;
  onOpenRehearsal: () => void;
  rehearsalDisabled: boolean;
}

export function SetlistStatusStrip({
  summary,
  onOpenRehearsal,
  rehearsalDisabled,
}: SetlistStatusStripProps): JSX.Element {
  const songCountLabel = `${summary.songCount} ${summary.songCount === 1 ? 'song' : 'songs'}`;
  const attentionLabel =
    summary.needsAttention > 0 ? `${summary.needsAttention} need attention` : null;

  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-md border border-hairline px-3.5 py-2.5',
        'font-mono text-label text-fg-muted'
      )}
    >
      <span className="text-fg">{songCountLabel}</span>

      <span className="flex-1" />

      {attentionLabel ? (
        <span className="text-destructive">{attentionLabel}</span>
      ) : null}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onOpenRehearsal}
        disabled={rehearsalDisabled}
        aria-label="Open rehearsal"
      >
        Open rehearsal
      </Button>
    </div>
  );
}
```

Notes:
- The `Button` import path matches the rest of the codebase (`@/components/ui/button`). Confirm `variant="outline"` and `size="sm"` exist; otherwise use the variants the project already employs in similar toolbars (e.g. `View files` button at `src/pages/setlist/[id].tsx:635`).
- The strip does not render the countdown — the countdown lives on the header line (Task 13). The `summary.countdown` field is still present for the header to read.

- [ ] **Step 4: Run, verify pass**

```bash
npx vitest run src/components/setlists/SetlistStatusStrip.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/setlists/SetlistStatusStrip.tsx src/components/setlists/SetlistStatusStrip.test.tsx
gt modify -c -m "feat(setlist): add SetlistStatusStrip component"
```

---

## Task 12 — Wire chip + memo into `SetlistSongList`

**Files:**
- Modify: `src/components/setlists/SetlistSongList.tsx`

This task changes the row layout: replace the inline key chip with `<SetlistRowChip />`, insert `<SetlistRowMemo />` under the title group, and remove the existing inline "no slides" coral text.

- [ ] **Step 1: Inspect the current row layout**

Read `src/components/setlists/SetlistSongList.tsx` from approximately line 78 (`SetlistSongRow`) through line 290 (desktop actions). Identify:
- The element rendering the key chip (around line 225).
- The element rendering the "no slides" warning (around line 236).
- Where to insert the memo sub-line — directly under the title cluster (around line 198–211).

- [ ] **Step 2: Add a `rowState` prop to the row component**

Update the row component's props interface to accept the new state. Example shape (preserve all existing props):

```ts
interface SetlistSongRowProps {
  /* existing props */
  rowState: RowState;
  onResolveBlocker: (setlistSongId: string, target: 'pick-key' | 'add-chart') => void;
}
```

Import `RowState`:

```ts
import type { RowState } from '@/types/setlist-readiness';
import { SetlistRowChip } from './SetlistRowChip';
import { SetlistRowMemo } from './SetlistRowMemo';
```

- [ ] **Step 3: Replace the inline key chip with `<SetlistRowChip />`**

Locate the existing key chip element (around line 225). Replace it with:

```tsx
<SetlistRowChip
  state={rowState.readiness}
  onResolveBlocker={(target) => onResolveBlocker(setlistSong.id, target)}
/>
```

Remove the entire "no slides" coral inline warning element (around line 236). The chip now expresses both `no-key` and `no-chart` states.

- [ ] **Step 4: Insert `<SetlistRowMemo />` under the title group**

Add directly under the title/artist element (around line 198–211):

```tsx
<SetlistRowMemo memo={rowState.memo} />
```

Ensure the column wrapping the title is a flex column (Tailwind `flex flex-col`) so the memo lays out beneath the title. If the existing layout already uses a column wrapper, just insert; otherwise wrap the title block.

- [ ] **Step 5: Update the list component to accept and forward `rowsBySetlistSongId`**

Update the `SetlistSongList` component's props:

```ts
import type { RowState } from '@/types/setlist-readiness';

interface SetlistSongListProps {
  /* existing props */
  rowsBySetlistSongId: ReadonlyMap<string, RowState>;
  onResolveBlocker: (setlistSongId: string, target: 'pick-key' | 'add-chart') => void;
}
```

In the `.map()` over `setlist.songs`, look up `const rowState = rowsBySetlistSongId.get(setlistSong.id) ?? { readiness: { kind: 'no-key' }, memo: { kind: 'none' } };` and pass it to the row. The fallback is defensive — in practice the map always contains the row.

- [ ] **Step 6: Verify no untouched broken references**

```bash
npx tsc -p tsconfig.app.json --noEmit
```

Expected: no new type errors in `SetlistSongList.tsx`.

- [ ] **Step 7: Commit**

```bash
git add src/components/setlists/SetlistSongList.tsx
gt modify -c -m "refactor(setlist): wire row chip + memo into SetlistSongList"
```

---

## Task 13 — Wire countdown + strip into `setlist/[id]` page; remove toolbar button

**Files:**
- Modify: `src/pages/setlist/[id].tsx`

- [ ] **Step 1: Import the hook and components**

At the top of `src/pages/setlist/[id].tsx`:

```ts
import { useSetlistReadiness } from '@/hooks/useSetlistReadiness';
import { SetlistStatusStrip } from '@/components/setlists/SetlistStatusStrip';
```

- [ ] **Step 2: Call the hook inside `SetlistPage`**

Locate the `SetlistPage` function (around line 95). After the existing setlist query resolves, call:

```ts
const readiness = useSetlistReadiness(setlist);
```

(`setlist` is the loaded current setlist. Adjust variable name to match what already exists in the function.)

- [ ] **Step 3: Render the countdown line under the existing date header**

Locate the header rendering around line 557–569. Below the current `EEEE, MMMM d` line, add:

```tsx
{readiness.summary.countdown ? (
  <p className="font-mono text-label text-fg-muted mt-0.5">
    {renderCountdown(readiness.summary.countdown)}
  </p>
) : null}
```

Add a local helper at module scope (or in the component above `return`):

```ts
import type { CountdownLabel } from '@/types/setlist-readiness';

function renderCountdown(label: CountdownLabel): string {
  switch (label.kind) {
    case 'today': {
      return 'Today';
    }
    case 'tomorrow': {
      return 'Tomorrow';
    }
    case 'future': {
      return `${label.dayName} in ${label.days} days`;
    }
    case 'past': {
      return `${label.days} days ago`;
    }
  }
}
```

- [ ] **Step 4: Mount the strip between the header and the song list**

Identify the existing area between the header (~line 557–569) and the song list (~line 679 where `SetlistSongList` is rendered). Insert:

```tsx
<SetlistStatusStrip
  summary={readiness.summary}
  onOpenRehearsal={handleOpenRehearsal}
  rehearsalDisabled={rehearsalDisabled}
/>
```

- [ ] **Step 5: Compute `rehearsalDisabled` and `handleOpenRehearsal`**

In the component body, before the return:

```ts
const rehearsalDisabled = Array.from(readiness.rowsBySetlistSongId.values()).every(
  (row) => row.readiness.kind !== 'ready'
);

const handleOpenRehearsal = useCallback(() => {
  // Open the existing FileViewer flow — the page already has state controlling
  // FileViewer open/closed. Locate that state setter (look for FileViewer usage
  // around line 635 where the existing "View files" button toggles it) and call
  // it here. Example:
  // setFileViewerOpen(true);
  setFileViewerOpen(true);
}, []);
```

The exact setter name must match the existing state in the file. Read the surrounding code to find it; if the existing "View files" button calls `() => setFileViewerOpen(true)` (or similar), reuse that mechanism.

- [ ] **Step 6: Remove the toolbar "View files" button**

Locate the `View files` button (around line 635). Remove the entire button element. The strip's `Open rehearsal` is now the single primary affordance.

- [ ] **Step 7: Pass `rowsBySetlistSongId` and `onResolveBlocker` to `SetlistSongList`**

At the `SetlistSongList` invocation:

```tsx
<SetlistSongList
  /* existing props */
  rowsBySetlistSongId={readiness.rowsBySetlistSongId}
  onResolveBlocker={handleResolveBlocker}
/>
```

Add the handler in the page body:

```ts
const handleResolveBlocker = useCallback(
  (setlistSongId: string, target: 'pick-key' | 'add-chart') => {
    // Open EditSongDialog for the given setlistSong. The dialog already exists
    // in this codebase at src/components/setlists/EditSongDialog.tsx. The page
    // already has state for "which setlistSong is being edited"; reuse it.
    setEditingSetlistSongId(setlistSongId);
    // Optionally pass `target` via dialog state if the dialog supports
    // anchoring to a specific slot. Phase A acceptance does not require the
    // dialog to auto-scroll to the right slot — opening it is sufficient.
  },
  []
);
```

If the existing edit-dialog state setter has a different name, use it. The behavior required for Phase A is: clicking a coral chip opens `EditSongDialog` for that setlistSong.

- [ ] **Step 8: Typecheck**

```bash
npx tsc -p tsconfig.app.json --noEmit
```

Expected: no new type errors in `setlist/[id].tsx`.

- [ ] **Step 9: Manual smoke**

```bash
npm run dev
```

Open `http://localhost:5173/`, sign in, open any setlist. Confirm:
- Date header has a second line below it ("Today", "Tomorrow", `{DayName} in N days`, or `N days ago`).
- A horizontal strip appears between the header and the song list with `N songs`, optional `M need attention`, and `Open rehearsal` ghost button.
- The toolbar `View files` button is gone.
- The song rows show the chip on the right (key letter for ready rows; `+ key` or `no chart` in coral for blocker rows).
- Heads-up memo sub-lines appear under titles when relevant; blocker rows show no memo sub-line.

- [ ] **Step 10: Commit**

```bash
git add src/pages/setlist/[id].tsx
gt modify -c -m "feat(setlist): wire readiness hook + strip + countdown into setlist page"
```

---

## Task 14 — Integration test for the page

**Files:**
- Create: `tests/pages/setlist-page.test.tsx`

This test instantiates the page with a seeded current setlist + historical org setlists and asserts the strip count, chip variants, memo variants, and toolbar absence.

- [ ] **Step 1: Inspect mocking strategy**

Read `src/pages/setlist/[id].tsx` to identify which hooks must be mocked: at minimum `useGetSetlist`, `useGetSetlistsByOrganization`, `useAuth`, and any mutation hooks invoked on the initial render. Note that `BrowserRouter` + `QueryClientProvider` may be required wrappers.

- [ ] **Step 2: Write the integration test**

```tsx
// tests/pages/setlist-page.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ user: { id: 'u', organizationId: 'org-1' } }),
}));

vi.mock('@/api/setlists/get', () => ({
  useGetSetlist: () => ({
    data: {
      id: 'current',
      name: 'Sunday',
      date: '2026-05-24',
      description: '',
      location: '',
      createdAt: '',
      updatedAt: '',
      songs: [
        {
          id: 'sls-1', songId: 'song-great', order: 0, key: 'E', notes: '', sectionOrder: [],
          song: {
            id: 'song-great', title: 'Great Are You Lord', artist: 'All Sons',
            files: [], keyedFiles: { E: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
            defaultSectionOrder: [],
          },
        },
        {
          id: 'sls-2', songId: 'song-holy', order: 1, key: undefined, notes: '', sectionOrder: [],
          song: {
            id: 'song-holy', title: 'Holy Holy Holy', artist: 'Terry',
            files: [], keyedFiles: {}, defaultSectionOrder: [],
          },
        },
        {
          id: 'sls-3', songId: 'song-bethany', order: 2, key: 'E', notes: '', sectionOrder: [],
          song: {
            id: 'song-bethany', title: 'Make Me a Bethany', artist: 'Jesus Image',
            files: [], keyedFiles: { E: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
            defaultSectionOrder: [],
          },
        },
        {
          id: 'sls-4', songId: 'song-with', order: 3, key: 'E', notes: '', sectionOrder: [],
          song: {
            id: 'song-with', title: 'Withholding Nothing', artist: 'William McDowell',
            files: [], keyedFiles: { G: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
            defaultSectionOrder: [],
          },
        },
      ],
    },
    isLoading: false,
  }),
}));

vi.mock('@/api/setlists/list', () => ({
  useGetSetlistsByOrganization: () => ({
    data: [
      // Past setlist where Great Are You Lord was played in G (heads-up: key changed)
      {
        id: 'past-1', name: 'Past', date: '2026-04-12', description: '', location: '',
        createdAt: '', updatedAt: '',
        songs: [
          { id: 'past-sls-1', songId: 'song-great', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} },
        ],
      },
      // Two more past setlists so the org has >=3 historical setlists
      { id: 'past-2', name: 'Past2', date: '2026-04-05', description: '', location: '', createdAt: '', updatedAt: '', songs: [] },
      { id: 'past-3', name: 'Past3', date: '2026-03-29', description: '', location: '', createdAt: '', updatedAt: '', songs: [] },
    ],
    isLoading: false,
  }),
}));

import { SetlistPage } from '@/pages/setlist/[id]';

function renderWithProviders() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/setlist/current']}>
        <Routes>
          <Route path="/setlist/:id" element={<SetlistPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('SetlistPage Phase A', () => {
  it('renders 4 songs and reports 2 need attention', async () => {
    renderWithProviders();
    expect(await screen.findByText(/4 songs/)).toBeInTheDocument();
    expect(screen.getByText(/2 need attention/i)).toBeInTheDocument();
  });

  it('renders blocker chips with their action verbs', async () => {
    renderWithProviders();
    expect(await screen.findByRole('button', { name: /add a key/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add a chart for e/i })).toBeInTheDocument();
  });

  it('renders heads-up memo for key change and for new-song', async () => {
    renderWithProviders();
    expect(await screen.findByText(/in G/)).toBeInTheDocument();
    expect(screen.getByText(/New for the team/)).toBeInTheDocument();
  });

  it('does not render the legacy "View files" toolbar button', async () => {
    renderWithProviders();
    expect(await screen.findByText(/Great Are You Lord/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^view files$/i })).not.toBeInTheDocument();
  });
});
```

Note: the import path `@/pages/setlist/[id]` may need to be a named export of `SetlistPage`. If the page currently uses a default export, switch it to a named export (`export function SetlistPage(...)`) for testability. Named exports are project convention.

- [ ] **Step 3: Run the integration test**

```bash
npx vitest run tests/pages/setlist-page.test.tsx
```

Expected: PASS on all 4 cases. If mocks are missing for additional hooks the page calls (e.g. mutation hooks), add the minimal mock returning `{ mutate: vi.fn(), isPending: false }` until the test renders.

- [ ] **Step 4: Run the entire test suite**

```bash
npm run test:run
```

Expected: All tests pass (the unit tests from Tasks 2–7 + component tests from Tasks 9–11 + this integration test).

- [ ] **Step 5: Commit**

```bash
git add tests/pages/setlist-page.test.tsx src/pages/setlist/[id].tsx
gt modify -c -m "test(setlist): add Phase A integration test for setlist page"
```

(`src/pages/setlist/[id].tsx` is included in the stage if the named-export change from Step 2 was needed.)

---

## Task 15 — Manual verification in Chrome

**Files:** none (manual)

- [ ] **Step 1: Start the dev server**

```bash
npm run dev
```

- [ ] **Step 2: Open the app in Chrome**

Navigate to `http://localhost:5173/`. Sign in if necessary. Open the Songs view.

- [ ] **Step 3: Open a setlist that has multiple songs across multiple keys**

Choose (or create) a setlist with: at least one healthy song, at least one song with no key, at least one song whose key has no chart, and at least one song that has not appeared in any prior setlist.

- [ ] **Step 4: Verify each design element matches the spec**

Walk through every requirement in `docs/superpowers/specs/2026-05-20-setlist-phase-a-design.md` §3 and confirm visually:

- Date header carries a countdown line beneath it.
- Strip between header and list: `{N} songs`, optional `{M} need attention`, `Open rehearsal` (ghost). Strip omits the middle segment when zero blockers.
- Each row: chip on the right is either the key letter (ready), `+ key` (no-key blocker), or `no chart` (no-chart blocker).
- Blocker rows have no memo sub-line.
- Healthy rows: heads-up memo if applicable (key change, new for team) shown in honey with a dot prefix; neutral memo otherwise; nothing if no past appearance and the org is brand new.
- Clicking a coral chip opens `EditSongDialog` for that setlistSong.
- The previous `View files` toolbar button is gone.

- [ ] **Step 5: Run lint to confirm no new warnings**

```bash
npm run lint
```

Expected: zero new warnings/errors introduced by Phase A files.

- [ ] **Step 6: Run typecheck**

```bash
npx tsc -p tsconfig.app.json --noEmit
```

Expected: zero new errors in any of the new or modified files.

- [ ] **Step 7: Final commit (if any cleanup landed)**

```bash
git status
# If anything is uncommitted (e.g. lint fixes):
gt modify -c -a -m "chore(setlist): final polish from manual verification"
```

- [ ] **Step 8: Push the stack**

```bash
gt submit
```

Expected: gt creates the PRs for the spec branch (already committed) and the implementation branch.

---

## Self-Review Notes

This plan has been reviewed against the spec:

- **§3.1 Readiness signals** — covered by Tasks 2, 9, 12.
- **§3.2 Memory line** — covered by Tasks 3–6, 10, 12.
- **§3.3 Status strip** — covered by Task 11, mounted by Task 13.
- **§3.4 Header countdown** — covered by Task 7, mounted by Task 13.
- **§3.5 Removed affordances** — toolbar button removed in Task 13 Step 6; inline "no slides" removed in Task 12 Step 3.
- **§4 Architecture** — files match the table in §4.2 + §4.3.
- **§5 Types** — covered by Task 1.
- **§6.1 Hook contract** — covered by Task 8.
- **§6.3 All-new suppression** — covered by Task 6 (with `HISTORICAL_THRESHOLD = 3`).
- **§7 Components** — Tasks 9, 10, 11. Component test files cover the render variants per spec §9.2.
- **§8 Edge cases** — exercised by the unit tests (Tasks 2–7) and the integration test (Task 14).
- **§9 Testing strategy** — bootstrap in Task 0; unit, component, and integration tests are written in their respective tasks.
- **§10 TS-React conformance** — discriminated unions in Task 1, named exports throughout, no `React.memo`, no `React.FC`, direct imports, `useMemo`/`useCallback` for stability.
- **§12 Open Questions** — Open Question #1 resolved during pre-flight (`useGetSetlistsByOrganization` exists at `src/api/setlists/list.ts:20`).
