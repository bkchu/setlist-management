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
        <span className="text-coral">{attentionLabel}</span>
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
