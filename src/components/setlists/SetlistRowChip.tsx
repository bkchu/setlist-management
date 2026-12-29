import type { ReactNode } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RowReadiness } from '@/types/setlist-readiness';

interface SetlistRowChipProps {
  state: RowReadiness;
  /** Opens the song's settings in this setlist, for a blocker as much as for a change of key. */
  onResolveBlocker: (target: 'pick-key' | 'add-chart') => void;
}

interface ChipProps {
  /** The song can't be played until this is dealt with. */
  isBlocker?: boolean;
  label: string;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}

/** A small button in a song's row. */
function Chip({ isBlocker, label, className, onClick, children }: ChipProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 text-label',
        // Reaches 44px for a finger without making the row taller.
        'relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[""]',
        'transition-colors duration-fast ease-out-quart',
        'focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base',
        isBlocker
          ? 'border-coral text-coral hover:bg-coral-soft'
          : 'border-hairline text-fg hover:border-hairline-strong hover:bg-surface-elevated',
        className
      )}
    >
      {children}
    </button>
  );
}

/** Marks a chip that names something, and not what a tap does, as a button. */
function OpensMark() {
  return <ChevronDownIcon aria-hidden className="-mr-0.5 h-3 w-3 opacity-60" strokeWidth={2} />;
}

/** Names what keeps a song from being played. */
function getBlockerLabel(state: Extract<RowReadiness, { kind: 'no-chart' | 'wrong-key' }>): string {
  if (state.kind === 'no-chart') {
    return 'Add chart';
  }

  return state.chartKey ? `Chart in ${state.chartKey}` : 'Fix chart';
}

/** Shows the key the team plays a song in, and beside it the one thing left to do before it can be played. */
function SetlistRowChip({ state, onResolveBlocker }: SetlistRowChipProps) {
  if (state.kind === 'no-key') {
    return (
      <Chip isBlocker label="Set the key for this song" onClick={() => onResolveBlocker('pick-key')}>
        Set key
      </Chip>
    );
  }

  const isBlocked = state.kind === 'no-chart' || state.kind === 'wrong-key';
  // Two buttons this close would otherwise catch each other's taps.
  const upperClass = 'max-sm:after:-bottom-0.5 sm:after:-left-0.5';
  const lowerClass = 'max-sm:after:-top-0.5 sm:after:-right-0.5';

  return (
    <div className="flex items-center gap-1.5 max-sm:flex-col-reverse max-sm:items-end">
      {isBlocked ? (
        <Chip
          isBlocker
          label={
            state.kind === 'no-chart'
              ? 'No chart. Add one'
              : `The chart can't be shown in ${state.key}. Fix it`
          }
          className={lowerClass}
          onClick={() => onResolveBlocker('add-chart')}
        >
          {getBlockerLabel(state)}
          {state.kind === 'wrong-key' && state.chartKey ? <OpensMark /> : null}
        </Chip>
      ) : null}
      <Chip
        label={`Key ${state.key}. Change it for everyone`}
        className={isBlocked ? upperClass : undefined}
        onClick={() => onResolveBlocker('pick-key')}
      >
        <span className="text-fg-muted">Key</span>
        <span className="font-mono">{state.key}</span>
        <OpensMark />
      </Chip>
    </div>
  );
}

export { SetlistRowChip };
