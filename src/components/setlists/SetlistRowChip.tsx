import { ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RowReadiness } from '@/types/setlist-readiness';

interface SetlistRowKeyProps {
  state: RowReadiness;
  /** Opens where the team's key is picked. */
  onPickKey: () => void;
}

interface SetlistRowBlockerProps {
  state: RowReadiness;
  /** Opens the song's chart. */
  onFixChart: () => void;
}

const FOCUS_RING =
  'focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base';

/** Marks a button that names something, and not what a tap does. */
function OpensMark() {
  return <ChevronDownIcon aria-hidden className="-mr-0.5 h-3 w-3 opacity-60" strokeWidth={2} />;
}

/** Shows the key the team plays a song in, drawn like the one on the song's chart, and opens where it is changed. */
function SetlistRowKey({ state, onPickKey }: SetlistRowKeyProps) {
  const hasKey = state.kind !== 'no-key';

  return (
    <button
      type="button"
      aria-label={hasKey ? `Team's key ${state.key}. Change it for everyone` : "Set the team's key"}
      onClick={onPickKey}
      className={cn(
        'inline-flex min-h-11 min-w-[76px] flex-col items-center justify-center rounded-md border px-2 py-1 text-label leading-tight',
        'transition-colors duration-fast ease-out-quart',
        FOCUS_RING,
        hasKey
          ? 'border-hairline text-fg-muted hover:border-hairline-strong hover:bg-surface-elevated'
          : 'border-coral text-coral hover:bg-coral-soft'
      )}
    >
      {hasKey ? (
        <>
          <span className="inline-flex items-center gap-1 font-mono text-title leading-tight text-fg">
            {state.key}
            <OpensMark />
          </span>
          <span className="whitespace-nowrap">Team's key</span>
        </>
      ) : (
        'Set key'
      )}
    </button>
  );
}

/** Names what is missing before a song can be played, or shows nothing when it can. */
function SetlistRowBlocker({ state, onFixChart }: SetlistRowBlockerProps) {
  if (state.kind !== 'no-chart' && state.kind !== 'wrong-key') {
    return null;
  }

  const hasNoChart = state.kind === 'no-chart';

  return (
    <button
      type="button"
      aria-label={hasNoChart ? 'No chart. Add one' : `No chart in ${state.key}. Fix it`}
      onClick={onFixChart}
      className={cn(
        'inline-flex items-center gap-1.5 self-start whitespace-nowrap rounded-sm border border-coral px-2 py-0.5 text-label text-coral',
        // Reaches 44px for a finger without making the row taller.
        'relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[""]',
        'transition-colors duration-fast ease-out-quart hover:bg-coral-soft',
        FOCUS_RING
      )}
    >
      {hasNoChart ? 'Add chart' : `No chart in ${state.key}`}
      {hasNoChart ? null : <OpensMark />}
    </button>
  );
}

export { SetlistRowBlocker, SetlistRowKey };
