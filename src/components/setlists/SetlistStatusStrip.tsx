import { PlusIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { SetlistSummary } from '@/types/setlist-readiness';

interface SetlistStatusStripProps {
  summary: SetlistSummary;
  onOpenCharts: () => void;
  chartsDisabled: boolean;
  onAddSong?: () => void;
  addSongDisabled?: boolean;
}

function SetlistStatusStrip({
  summary,
  onOpenCharts,
  chartsDisabled,
  onAddSong,
  addSongDisabled,
}: SetlistStatusStripProps): JSX.Element {
  const songCountLabel = `${summary.songCount} ${summary.songCount === 1 ? 'song' : 'songs'}`;
  const attentionLabel =
    summary.needsAttention > 0 ? `${summary.needsAttention} need attention` : null;

  // Honey follows the page's primary verb. Empty → Add the first song.
  // Ready (has songs + zero blockers) → Open charts (consume what's built).
  // Blockers → neither; the coral chips on the rows are the loud voice.
  const isEmpty = summary.songCount === 0;
  const isReady = !isEmpty && summary.needsAttention === 0;
  const addSongVariant = isEmpty ? 'default' : 'ghost';
  const chartsVariant = isReady ? 'default' : 'ghost';

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-hairline px-3.5 py-1.5',
        'font-mono text-label text-fg-muted'
      )}
    >
      <span className="whitespace-nowrap text-fg">{songCountLabel}</span>

      {attentionLabel ? (
        <>
          <span aria-hidden>·</span>
          <span className="whitespace-nowrap text-coral">{attentionLabel}</span>
        </>
      ) : null}

      <span className="flex-1" />

      {onAddSong ? (
        <Button
          type="button"
          variant={addSongVariant}
          size="sm"
          className="font-sans"
          onClick={onAddSong}
          disabled={addSongDisabled}
          aria-label="Add song"
        >
          <PlusIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
          Add song
        </Button>
      ) : null}

      {/* From md up the page header holds this button. */}
      <Button
        type="button"
        variant={chartsVariant}
        size="sm"
        className="font-sans md:hidden"
        onClick={onOpenCharts}
        disabled={chartsDisabled}
        aria-label="Open charts"
      >
        Open charts
      </Button>
    </div>
  );
}

export { SetlistStatusStrip };
