# Setlist Detail Page — Phase A: Readiness, Memory, Time-shape

**Date:** 2026-05-20
**Status:** Draft, pending user review
**Scope:** `src/pages/setlist/[id].tsx` and direct children
**Phase B (out of scope, planned next):** Band-facing read view, musician assignments, sharing

---

## 1. Overview

The setlist detail page today is a *building* tool. The product's stated success metric is "zero confusion before Sunday" — a *coordination* outcome. Phase A makes the leader-facing build experience thoughtful by surfacing three classes of signal the system already has:

1. **Readiness** — what is actually not ready to perform on Sunday.
2. **Memory** — what the tool already remembers about each song (last played, last key).
3. **Time-shape** — when Sunday is, and how to step into rehearsal.

No new data is collected. No schema changes. Phase A is pure surfacing of data already in the model, paired with a redesign of how the page expresses song state.

---

## 2. Goals and Non-goals

### Goals

- A leader scanning the setlist on Saturday night can answer "is anything broken?" in one glance.
- For each song, the row visibly distinguishes "this is broken" (blocker) from "this is notable" (heads-up).
- Continuity is visible: the tool reads as if it remembers what you played and how you played it.
- The page frames the setlist as a moment in time, not a document. Rehearsal is one click from the page header, not buried.

### Non-goals

- No band-facing surface, no read links, no sharing (Phase B).
- No musician assignments / "who's playing" roles (Phase B).
- No tempo/BPM display or runtime totals (cut from scope — duration data is not maintained).
- No mode-aware layout (planning vs rehearsal vs Sunday — Phase B or later).
- No schema changes; `Song.keyHistory` is left untouched and unused for memory computation.

---

## 3. Behavioural Specification

### 3.1 Readiness signals

Four signals total. Two severity tiers.

| Signal | Meaning | Severity |
|---|---|---|
| **A: no-key** | The setlist song has no `key` selected. | Blocker (coral) |
| **B: no-chart** | The setlist song has a `key` selected, but `song.keyedFiles[key]` is empty or undefined. | Blocker (coral) |
| **C: key-changed** | The song was performed in a prior setlist with a different `key` than the one selected here. | Heads-up (honey) |
| **D: new-song** | The song has never appeared in any prior setlist for this organization. | Heads-up (honey) |

Tiers carry distinct visual channels, not just colors:

- **Blocker** lives in the **right-side chip column** as a coral chip with a verb (`+ key`, `no chart`). Clicking the chip opens `EditSongDialog` at the appropriate slot.
- **Heads-up** lives in the **sub-line under the song title** as honey-colored mono text with a small honey dot prefix.

These two channels never overlap. The title sub-line never gets coral; the chip column never carries memory.

When a blocker is present, the row suppresses its memory sub-line entirely. Attention is the only message that row carries.

### 3.2 Memory line (recall depth)

Below the song title, when no blocker is present, the row shows one of three memo states:

- **Heads-up** (honey + dot prefix):
  - `key-changed`: `Last {MMM d}, in {prevKey} → now {currKey}`
  - `new-song`: `New for the team`
- **Neutral** (`fg-dim`, no dot): `Last {relative-date}, in {key}` where the prior performance used the same key.
- **None**: no prior performance to report and signal suppressed (see §6 edge cases).

Memo text is mono (`Geist Mono`) because keys and dates are data. The mono switch is itself a signal that the sub-line is the tool's recall, not narrative.

### 3.3 Status strip

A single horizontal strip mounted between the page header and the song list:

```
{N} songs                              {M need attention}   [Open rehearsal]
```

- `{N} songs`: count of `setlist.songs`.
- `{M need attention}`: count of rows whose `RowReadiness.kind !== 'ready'`. Heads-ups do not count. When `M === 0`, the segment is omitted entirely; the strip says less when there is less to say.
- `[Open rehearsal]`: ghost-variant button. Disabled when no song has both a key and a chart for that key (no rehearsal possible). On click, opens the existing `FileViewer` flow.

### 3.4 Header countdown

Below the existing `EEEE, MMMM d` header line, a single mono `fg-muted` line:

- `Today` if `isSameDay(setlist.date, now)`
- `Tomorrow` if `isSameDay(setlist.date, addDays(now, 1))`
- `{dayName} in N days` if `setlist.date` is in the future, where `{dayName}` is the actual day-of-week of the setlist date (e.g. `Sunday in 4 days`, `Wednesday in 9 days`).
- `N days ago` if `setlist.date` is in the past.

### 3.5 Removed affordances

- The existing inline coral `"no slides"` text on the row (`SetlistSongList.tsx`, around line 236) is removed. The chip carries this signal.
- The toolbar `View files` button (`src/pages/setlist/[id].tsx` around line 635) is removed. The strip's `Open rehearsal` button is the single primary affordance for entering rehearsal mode.

Two affordances for one action is decoration; one is doctrine.

---

## 4. Architecture

### 4.1 Layering

```
┌────────────────────────────────────────────────────────────┐
│  src/pages/setlist/[id].tsx                                │
│    ├─ useSetlistReadiness(setlist)                         │
│    ├─ <Header />          (date + countdown line)          │
│    ├─ <SetlistStatusStrip summary={...} />                 │
│    └─ <SetlistSongList rowsBySetlistSongId={...} />        │
│         └─ <SetlistSongRow>                                │
│              ├─ <SetlistRowMemo memo={...} />              │
│              └─ <SetlistRowChip state={...} ... />         │
└────────────────────────────────────────────────────────────┘

Hook is the single source of derivation.
Components are pure presentation.
```

### 4.2 New files

| Path | Purpose |
|---|---|
| `src/hooks/useSetlistReadiness.ts` | Hook orchestrating derivation. Reads current setlist + historical setlists, returns `{ rowsBySetlistSongId, summary }`. |
| `src/lib/setlist-readiness.ts` | Pure helpers: `computeRowReadiness`, `computeRowMemo`, `buildAppearanceIndex`, `formatMemoDate`. Zero React. |
| `src/lib/dates.ts` | `formatSetlistCountdown(date, now): CountdownLabel`. Extracted from page; reusable by setlist-list relative-label if alignment permits. |
| `src/components/setlists/SetlistStatusStrip.tsx` | The strip beneath the header. |
| `src/components/setlists/SetlistRowChip.tsx` | The flexing right-column chip: ready / no-key / no-chart. |
| `src/components/setlists/SetlistRowMemo.tsx` | The sub-line under the song title: heads-up / neutral / none. |
| `tests/lib/setlist-readiness.test.ts` | Unit tests for pure helpers. |
| `tests/lib/dates.test.ts` | Unit tests for countdown helper. |
| `tests/components/setlists/SetlistStatusStrip.test.tsx` | Component tests. |
| `tests/components/setlists/SetlistRowChip.test.tsx` | Component tests. |
| `tests/components/setlists/SetlistRowMemo.test.tsx` | Component tests. |
| `tests/pages/setlist-page.test.tsx` | Integration test. |

### 4.3 Modified files

| Path | Changes |
|---|---|
| `src/pages/setlist/[id].tsx` | Call `useSetlistReadiness`. Mount `SetlistStatusStrip`. Add countdown line under header. Remove toolbar `View files` button. Pass `rowsBySetlistSongId` to `SetlistSongList`. |
| `src/components/setlists/SetlistSongList.tsx` | Pass row state to each row. Remove inline `"no slides"` coral text. Replace inline key chip with `<SetlistRowChip />`. Insert `<SetlistRowMemo />` directly below the title group. |
| `src/api/setlists/*` or equivalent | If `useGetOrgSetlists()` does not already exist, add it. (TBD during implementation; see Open Questions.) |

---

## 5. Types

All types live in `src/types/setlist-readiness.ts` (new) and are imported directly (no barrel).

```ts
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

**Discriminated-union discipline:** every state carrier in this feature uses a `kind` tag. Components consume with exhaustive `switch` statements, so adding a new state variant in the future yields a TypeScript compile error at every render site — making it impossible to ship a half-handled state.

---

## 6. Data Flow

### 6.1 Hook contract

```ts
export function useSetlistReadiness(setlist: Setlist): ReadinessResult
```

Behavior:

1. Calls `useGetOrgSetlists()` for historical context (excludes current setlist's id; only setlists with `date < setlist.date` are used for appearance lookup).
2. Builds an `appearanceIndex: ReadonlyMap<songId, SetlistAppearance[]>`, sorted by `date` descending. Built once per change to the historical query result, memoized.
3. Computes `RowState` for each `setlist.songs[i]` via pure helpers.
4. Computes `SetlistSummary` (song count, blocker count, countdown).
5. Returns `{ rowsBySetlistSongId, summary }`. Both memoized.

While the historical query is loading, the hook returns an empty appearance index — every memo becomes either `none` or `headsup: 'new-song'` depending on the all-new suppression rule (§6.3). When the query resolves, memoization picks up the new index and the page re-renders with full memory.

### 6.2 Pure helpers

```ts
// src/lib/setlist-readiness.ts

export function computeRowReadiness(
  setlistSong: SetlistSong
): RowReadiness {
  if (!setlistSong.key) {
    return { kind: 'no-key' };
  }

  const keyedFiles = setlistSong.song.keyedFiles?.[setlistSong.key];
  if (!keyedFiles || keyedFiles.length === 0) {
    return { kind: 'no-chart', key: setlistSong.key };
  }

  return { kind: 'ready' };
}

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

  if (currentKey && lastKey && currentKey !== lastKey) {
    const dateLabel = formatMemoDate(lastAppearance.date, now);
    return {
      kind: 'headsup',
      variant: 'key-changed',
      text: `Last ${dateLabel}, in ${lastKey} → now ${currentKey}`,
    };
  }

  if (!lastKey) {
    const dateLabel = formatMemoDate(lastAppearance.date, now);
    return { kind: 'neutral', text: `Last ${dateLabel}` };
  }

  const dateLabel = formatMemoDate(lastAppearance.date, now);
  return { kind: 'neutral', text: `Last ${dateLabel}, in ${lastKey}` };
}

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

  // Sort each list by date descending so [0] is the most recent.
  for (const appearances of index.values()) {
    appearances.sort((left, right) => right.date.getTime() - left.date.getTime());
  }

  return index;
}

export function formatMemoDate(date: Date, now: Date): string {
  // "Apr 12" for the current year; "Apr 12, 2025" if older.
  // Implementation uses date-fns: same year → 'MMM d', else 'MMM d, yyyy'.
  ...
}
```

### 6.3 All-new suppression

When `appearanceIndex` is empty for *every* song in the current setlist AND `setlists.length < 3` (the org is new), the hook overrides the per-row "new-song" heads-up to `kind: 'none'`. This avoids decorating a brand-new org's first setlist with `New for the team` on every line.

Threshold of 3 prior setlists is enough signal that the system has memory to share. Below that, silence is more honest.

### 6.4 Countdown helper

```ts
// src/lib/dates.ts

export function formatSetlistCountdown(
  setlistDate: Date,
  now: Date
): CountdownLabel | null {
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

Component renders by mapping the discriminated union to text. Phrasing:
- `today` → `Today`
- `tomorrow` → `Tomorrow`
- `future`, `days === N` → `{dayName} in {N} days`
- `past`, `days === N` → `{N} days ago`

---

## 7. Components

All components use named exports, named prop interfaces, no `React.FC`, no `React.memo` (per project conventions). They follow the design system specifications in `DESIGN.md`.

### 7.1 `SetlistStatusStrip`

```ts
interface SetlistStatusStripProps {
  summary: SetlistSummary;
  onOpenRehearsal: () => void;
  rehearsalDisabled: boolean;
}

export function SetlistStatusStrip(props: SetlistStatusStripProps): JSX.Element
```

Render shape:
- One row, flex, hairline border, 6px radius, padding `10px 14px`.
- Left: `{summary.songCount} songs` (mono, `fg-muted`).
- Middle (omitted when `summary.needsAttention === 0`): `{summary.needsAttention} need attention` (mono, `destructive`).
- Right: countdown text (mono, `fg-muted`) + `Open rehearsal` ghost button.

### 7.2 `SetlistRowChip`

```ts
interface SetlistRowChipProps {
  state: RowReadiness;
  onResolveBlocker: (target: 'pick-key' | 'add-chart') => void;
}

export function SetlistRowChip(props: SetlistRowChipProps): JSX.Element
```

Render shape (mono chip, 4px radius, 2px/6px padding, 22px height; hitbox padded to ≥30px on touch):

- `ready` (with no `key` in the prop signature — pass key via separate prop or include in `ready` variant; see implementation): hairline border, `fg-default`, key letter as content.
- `no-key`: `destructive` border + `destructive` text, content `+ key`. Button semantics. Click → `onResolveBlocker('pick-key')`. `aria-label="Add a key for this song"`.
- `no-chart`: `destructive` border + `destructive` text, content `no chart`. Button semantics. Click → `onResolveBlocker('add-chart')`. `aria-label="Add a chart for {key}"`.

The `ready` variant carries its `key` letter directly (see §5). The chip never needs a separate `key` prop; the discriminated union exhaustively describes the chip's render input.

### 7.3 `SetlistRowMemo`

```ts
interface SetlistRowMemoProps {
  memo: RowMemo;
}

export function SetlistRowMemo(props: SetlistRowMemoProps): JSX.Element | null
```

- `none`: returns `null`. No DOM at all.
- `neutral`: `<span>` mono, `fg-dim`, text from prop.
- `headsup`: `<span>` mono, `accent` (honey). Prefix small honey dot (`<span aria-hidden>`). Text from prop.

---

## 8. Edge Cases and Behaviour Under Stress

| Scenario | Behaviour |
|---|---|
| Empty setlist (no songs) | Strip shows `0 songs`, no middle segment, rehearsal disabled. Existing empty state below renders. |
| Setlist with all songs new (org-wide < 3 prior setlists) | All "new-song" heads-ups suppressed to `kind: 'none'`. Rows look calm. |
| Setlist with all songs new (org with ≥ 3 prior setlists) | Every row legitimately gets `New for the team`. Probably an unusual but real scenario (themed service, special event). Render as-is. |
| Past appearance has no `key` (legacy data) | Neutral memo `Last MMM d` without key letter. No key-changed heads-up. |
| Past appearance same key | Neutral memo with key. |
| Multiple past appearances, different keys | Most recent only; no list. |
| Same-day past setlist (rare) | Excluded from index (only `date < currentSetlistDate`). |
| Viewing a past setlist | Countdown returns `{ kind: 'past' }`. Rehearsal CTA stays available but its semantic is now "review files" — acceptable for Phase A. |
| Setlist `date` missing | Header omits countdown line. Strip drops countdown segment. (Should never happen; defensive only.) |
| `useGetOrgSetlists()` errors | Hook returns empty index. Page renders without memory. Error not surfaced (decoration). |
| Drag-reordering active | Row state pass-through unaffected; rowStates keyed by `setlistSong.id`, not by index. |
| Editing a song's key in the dialog | Mutation invalidates setlist query → re-renders → readiness recomputes. Blocker chip flips to ready chip without page-level state. |

---

## 9. Testing Strategy

### 9.1 Unit (Vitest)

**`tests/lib/setlist-readiness.test.ts`**

- `computeRowReadiness`: 3 cases (ready / no-key / no-chart).
- `computeRowMemo`:
  - No appearances → `new-song` heads-up.
  - One appearance, same key → neutral with key.
  - One appearance, different key → `key-changed` heads-up.
  - One appearance, no key → neutral without key.
  - Two appearances → uses the most recent.
- `buildAppearanceIndex`:
  - Excludes current setlist by id.
  - Excludes future setlists by date.
  - Sorts each song's appearances by date descending.
- `formatMemoDate`:
  - Same year → `MMM d`.
  - Different year → `MMM d, yyyy`.

**`tests/lib/dates.test.ts`**

- `formatSetlistCountdown`:
  - Today, tomorrow, +N days (returns dayName), -N days (past).
  - Year boundary (Dec 31 → Jan 5).

### 9.2 Component (RTL + jsdom)

**`SetlistStatusStrip.test.tsx`**

- Renders `N songs` count.
- Hides middle segment when `needsAttention === 0`.
- Shows `{M} need attention` in `destructive` styling when `> 0`.
- `Open rehearsal` button disabled when `rehearsalDisabled === true`.
- Click on rehearsal invokes `onOpenRehearsal`.

**`SetlistRowChip.test.tsx`**

- `ready` variant: renders the key letter, no destructive border.
- `no-key`: renders `+ key`, has button role + `aria-label`. Click invokes `onResolveBlocker('pick-key')`.
- `no-chart`: renders `no chart`, has button role + `aria-label` including the key. Click invokes `onResolveBlocker('add-chart')`.

**`SetlistRowMemo.test.tsx`**

- `none` → renders nothing.
- `neutral` → renders text in `fg-dim` mono.
- `headsup` → renders text in `accent` mono with honey dot prefix.

### 9.3 Integration (`tests/pages/setlist-page.test.tsx`)

Seed:
- Setlist on `2026-05-24` with 4 songs:
  1. `Great Are You Lord`, key `E`, prior appearance in `G`.
  2. `Holy Holy Holy`, no key.
  3. `Make Me a Bethany`, key `E`, no prior appearances.
  4. `Withholding Nothing`, key `E`, no chart for `E`.
- Org has ≥3 past setlists (so heads-ups aren't suppressed).

Assertions:
- Status strip text contains `4 songs`, `2 need attention`.
- Row 1 sub-line contains `Last`, `G`, `→`, `E`. Honey class applied.
- Row 2: coral chip with `+ key`. No sub-line.
- Row 3 sub-line contains `New for the team`. Honey class applied.
- Row 4: coral chip with `no chart`. No sub-line.
- Toolbar does not contain a `View files` button.
- Clicking `+ key` opens `EditSongDialog` (mock the dialog open prop).

### 9.4 Visual & a11y

- Honey accent stays ≤10% of any rendered viewport (`design rule` in `DESIGN.md`).
- Coral chips have `aria-label` providing the action verb to assistive tech.
- Tab order: chip is focusable when it's interactive (blocker variants only); `ready` chip is not a button.
- Contrast: coral on `bg-base` ≥4.5:1 (the `destructive` token at oklch(60% 0.18 25) on oklch(14% 0.008 60) passes).

---

## 10. Modern TS-React Conformance

This section is a checklist for implementation review.

| Rule | Application in this design |
|---|---|
| Discriminated unions over nullable booleans | `RowReadiness`, `RowMemo`, `CountdownLabel` all use `kind` tags. |
| `interface` for prop shapes, `type` for unions | All component props use `interface`; all state carriers use `type`. |
| Named exports, no barrel files | Each module exports named symbols; consumers import direct paths. |
| 3+ char identifiers | Enforced; no `i`, `c`, `m`. Singular vars in `.map`/`.filter` (`setlistSong`, `appearance`). |
| Braces on `if`/`else` | All branches braced. |
| `max-statements: 15` per function | All helpers stay well under; the hook is structured as 4 memoized blocks. |
| No `React.memo` | Memoization handled via `useMemo`/`useCallback`. |
| No `React.FC` | Components return `JSX.Element` (or `JSX.Element \| null` for `SetlistRowMemo`). |
| `useMemo` for derived data | Appearance index, row map, summary all memoized. |
| `useCallback` for handlers passed to children | `onResolveBlocker`, `onOpenRehearsal` stable across renders. |
| Strict null checks | No `!` non-null assertions; explicit guards. |
| `date-fns` for dates | `isSameDay`, `addDays`, `differenceInCalendarDays`, `format`. |
| `as const` for literal arrays | Already used in `AVAILABLE_KEYS`; new arrays follow the pattern. |
| Direct imports from source | No `@/components/index` style; always `@/components/setlists/SetlistRowChip`. |

---

## 11. Out of Scope (Phase B preview)

These items are explicitly deferred and motivate Phase A's shape (Phase A surfaces what's already true; Phase B adds new truths):

- Band-facing read view (a separate route or shareable link).
- Musician assignments per song (who plays what).
- Notifications / "send to team" flows.
- Mode-aware page layout (planning ↔ rehearsal ↔ Sunday).
- Tempo (BPM) and duration display — requires data we don't reliably have.
- Service-flow vs setlist-order distinction.

Phase B begins after Phase A ships and the leader experience is verified to be calm.

---

## 12. Open Questions

1. **`useGetOrgSetlists()` exists?** The investigator surfaced song queries and individual setlist queries but did not confirm an org-wide setlist listing hook. Implementation step 1 is to confirm or add this hook. If adding it requires extending the API layer or fetching N setlists eagerly is a concern, we should discuss caching strategy.
2. **Setlist-list relative-label sharing.** The existing `setlist-list.tsx` uses its own relative-date logic. Phase A extracts `formatSetlistCountdown` to `src/lib/dates.ts`; whether to refactor `setlist-list.tsx` to consume the same helper is a small scope decision deferred to the implementation plan.
3. **`Open rehearsal` button text in past-setlist context.** Today's spec keeps it as `Open rehearsal` even when viewing past setlists. Acceptable. If user feedback says this reads off, we can switch to `Open files` for past setlists in a follow-up.
4. **Hit target on the coral chip.** Chip visual height is 22px (per DESIGN.md). Touch interaction requires ≥30px target. Implementation uses an outer button element with extra padding to enlarge the hitbox without changing the visible chip dimensions.
