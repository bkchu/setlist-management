import { ChevronDownIcon } from 'lucide-react';
import { pluralize } from '@/lib/pluralize';
import { cn } from '@/lib/utils';
import type { RowReadiness } from '@/types/setlist-readiness';
import { SetlistRowLine } from './setlist-row-line';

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

interface SetlistRowDoubtProps {
  /** How many chords may be wrong. */
  count: number;
  /** Opens the screen that goes through them. */
  onCheck: () => void;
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

/** Words what is wrong with the only chart a song has. */
function describeWrongChart({ key, chartKey }: Extract<RowReadiness, { kind: 'wrong-key' }>): string {
  return chartKey ? `The chart is in ${chartKey}, not ${key}.` : `The chart may not be in ${key}.`;
}

/** Names what is missing before a song can be played, or shows nothing when it can. */
function SetlistRowBlocker({ state, onFixChart }: SetlistRowBlockerProps) {
  if (state.kind === 'no-chart') {
    return <SetlistRowLine isAlert text="No chart yet." actionLabel="Add chart" onAction={onFixChart} />;
  }

  return state.kind === 'wrong-key' ? (
    <SetlistRowLine
      isAlert
      text={describeWrongChart(state)}
      actionLabel="See options"
      onAction={onFixChart}
    />
  ) : null;
}

/** Offers to check the chords the app guessed at. The song can be played, so it stays quiet. */
function SetlistRowDoubt({ count, onCheck }: SetlistRowDoubtProps) {
  return (
    <SetlistRowLine
      text={`The app isn't sure of ${pluralize(count, 'chord')}.`}
      actionLabel={count === 1 ? 'Check it' : 'Check them'}
      onAction={onCheck}
    />
  );
}

export { SetlistRowBlocker, SetlistRowDoubt, SetlistRowKey };
