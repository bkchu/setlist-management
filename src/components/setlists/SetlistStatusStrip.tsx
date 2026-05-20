import { PlusIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { SetlistSummary } from '@/types/setlist-readiness';

interface SetlistStatusStripProps {
  summary: SetlistSummary;
  onOpenRehearsal: () => void;
  rehearsalDisabled: boolean;
  onAddSong?: () => void;
  addSongDisabled?: boolean;
}

export function SetlistStatusStrip({
  summary,
  onOpenRehearsal,
  rehearsalDisabled,
  onAddSong,
  addSongDisabled,
}: SetlistStatusStripProps): JSX.Element {
  const songCountLabel = `${summary.songCount} ${summary.songCount === 1 ? 'song' : 'songs'}`;
  const attentionLabel =
    summary.needsAttention > 0 ? `${summary.needsAttention} need attention` : null;

  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-md border border-hairline px-3.5 py-1.5',
        'font-mono text-label text-fg-muted'
      )}
    >
      <span className="text-fg">{songCountLabel}</span>

      {attentionLabel ? (
        <>
          <span aria-hidden>·</span>
          <span className="text-coral">{attentionLabel}</span>
        </>
      ) : null}

      <span className="flex-1" />

      {onAddSong ? (
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onAddSong}
          disabled={addSongDisabled}
          aria-label="Add song"
        >
          <PlusIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
          Add song
        </Button>
      ) : null}

      <Button
        type="button"
        variant="ghost"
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
