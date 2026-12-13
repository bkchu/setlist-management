import { cn } from '@/lib/utils';
import type { RowReadiness } from '@/types/setlist-readiness';

interface SetlistRowChipProps {
  state: RowReadiness;
  onResolveBlocker: (target: 'pick-key' | 'add-chart') => void;
}

const READY_BASE =
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-label';

// Uses coral (project's destructive/danger semantic token) rather than the
// generic `destructive` Tailwind alias, which is not wired to the same value.
const BLOCKER_BASE =
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-label ' +
  'border-coral text-coral hover:bg-coral-soft ' +
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base ' +
  'transition-colors duration-fast ease-out-quart';

function SetlistRowChip({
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

export { SetlistRowChip };
