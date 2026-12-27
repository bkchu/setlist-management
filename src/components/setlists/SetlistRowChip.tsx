import { pluralize } from '@/lib/pluralize';
import { cn } from '@/lib/utils';
import type { RowReadiness } from '@/types/setlist-readiness';

interface SetlistRowChipProps {
  state: RowReadiness;
  /** Opens the song's settings in this setlist, for a blocker as much as for a change of key. */
  onResolveBlocker: (target: 'pick-key' | 'add-chart') => void;
  /** Opens the chords to check on the song's chart. */
  onCheckChords?: () => void;
}

const READY_BASE =
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-label';

// Reaches 44px for a finger without making the row taller.
const TOUCH_TARGET = 'relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[""]';

const READY_BUTTON = cn(
  TOUCH_TARGET,
  'border-hairline hover:border-hairline-strong hover:bg-surface-elevated',
  'transition-colors duration-fast ease-out-quart',
  'focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base'
);

// Uses coral (project's destructive/danger semantic token) rather than the
// generic `destructive` Tailwind alias, which is not wired to the same value.
const BLOCKER_BASE =
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-label ' +
  'border-coral text-coral hover:bg-coral-soft ' +
  'relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[""] ' +
  'focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base ' +
  'transition-colors duration-fast ease-out-quart';

function SetlistRowChip({
  state,
  onResolveBlocker,
  onCheckChords,
}: SetlistRowChipProps) {
  if (state.kind === 'ready') {
    return (
      <div className="flex items-center gap-1.5 max-sm:flex-col-reverse max-sm:items-end">
        {state.checkCount ? (
          <button
            type="button"
            className={cn(READY_BASE, READY_BUTTON, 'whitespace-nowrap text-coral max-sm:after:-top-0.5 sm:after:-right-0.5')}
            onClick={onCheckChords}
            aria-label={`Check ${pluralize(state.checkCount, 'chord')}`}
          >
            {state.checkCount} to check
          </button>
        ) : null}
        <button
          type="button"
          className={cn(
            READY_BASE,
            READY_BUTTON,
            'min-w-9 justify-center text-fg',
            state.checkCount && 'max-sm:after:-bottom-0.5 sm:after:-left-0.5'
          )}
          onClick={() => onResolveBlocker('pick-key')}
          aria-label={`Key ${state.key}. Change the key`}
        >
          {state.key}
        </button>
      </div>
    );
  }

  if (state.kind === 'no-key') {
    return (
      <button
        type="button"
        className={BLOCKER_BASE}
        onClick={() => onResolveBlocker('pick-key')}
        aria-label="Set a key for this song"
      >
        <span aria-hidden>+</span>
        <span>key</span>
      </button>
    );
  }

  if (state.kind === 'reading') {
    return (
      <span className={cn(READY_BASE, 'border-hairline text-fg-muted')}>
        {state.key}
        <span className="text-fg-muted">changing key</span>
      </span>
    );
  }

  if (state.kind === 'which-key') {
    return (
      <button
        type="button"
        className={BLOCKER_BASE}
        onClick={() => onResolveBlocker('add-chart')}
        aria-label={`Key ${state.key}. Check which key the chart is written in`}
      >
        <span className="text-fg">{state.key}</span>
        check key
      </button>
    );
  }

  if (state.kind === 'wrong-key') {
    return (
      <button
        type="button"
        className={BLOCKER_BASE}
        onClick={() => onResolveBlocker('add-chart')}
        aria-label={`The chart can't be shown in ${state.key}`}
      >
        not in {state.key}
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
      <span className="text-fg">{state.key}</span>
      no chart
    </button>
  );
}

export { SetlistRowChip };
