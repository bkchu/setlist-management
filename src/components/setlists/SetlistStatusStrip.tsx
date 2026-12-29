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
  /** Opens the first song that can't be played yet. */
  onResolveFirst?: () => void;
}

function SetlistStatusStrip({
  summary,
  onOpenCharts,
  chartsDisabled,
  onAddSong,
  addSongDisabled,
  onResolveFirst,
}: SetlistStatusStripProps) {
  const songCountLabel = `${summary.songCount} ${summary.songCount === 1 ? 'song' : 'songs'}`;
  const attentionLabel =
    summary.needsAttention > 0
      ? `${summary.needsAttention} ${summary.needsAttention === 1 ? 'needs' : 'need'} attention`
      : null;

  // With something to fix, the coral button in its row is the only thing that stands out.
  const isReady = !chartsDisabled && summary.needsAttention === 0;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:gap-y-2.5 rounded-md border border-hairline px-3.5 py-1.5 max-sm:pt-3 sm:gap-x-4',
        'font-mono text-label text-fg-muted'
      )}
    >
      <span className="whitespace-nowrap text-fg">{songCountLabel}</span>

      {attentionLabel ? (
        <>
          <span aria-hidden>·</span>
          <button
            type="button"
            className="relative whitespace-nowrap rounded-sm text-fg underline decoration-fg/40 underline-offset-4 transition-colors duration-fast ease-out-quart after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-[''] hover:decoration-fg focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base"
            onClick={onResolveFirst}
          >
            {attentionLabel}
          </button>
        </>
      ) : null}

      {summary.changing > 0 ? (
        <>
          <span aria-hidden>·</span>
          <span role="status" className="whitespace-nowrap">
            {summary.changing} still changing key
          </span>
        </>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5 max-sm:w-full max-sm:justify-between sm:ml-auto">
      {onAddSong ? (
        <Button
          type="button"
          variant={summary.songCount === 0 ? 'default' : 'ghost'}
          size="sm"
          className="font-sans max-sm:-ml-3"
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
        variant={isReady ? 'default' : 'outline'}
        size="sm"
        className="ml-auto font-sans md:hidden"
        onClick={onOpenCharts}
        disabled={chartsDisabled}
        aria-label="Open charts"
      >
        Open charts
      </Button>
      </div>
    </div>
  );
}

export { SetlistStatusStrip };
