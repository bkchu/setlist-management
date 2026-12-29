import { cn } from "@/lib/utils";

interface SetlistRowLineProps {
  text: string;
  /** Someone else did this since the person last looked. */
  isNews?: boolean;
  /** Names what a tap does to take it back; missing where it is not this person's to take back. */
  undoLabel?: string;
  onUndo?: () => void;
}

/** Says what someone changed about a song in a setlist, with the way back beside it when it was this person. */
function SetlistRowLine({ text, isNews, undoLabel, onUndo }: SetlistRowLineProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <p
        role="status"
        className={cn("text-pretty text-body leading-snug", isNews ? "text-honey" : "text-fg")}
      >
        {text}
      </p>
      {undoLabel && onUndo ? (
        <button
          type="button"
          onClick={onUndo}
          // Reaches 44px for a finger without making the row taller.
          className="relative whitespace-nowrap rounded-sm border border-hairline-strong px-2.5 py-1 text-label text-fg transition-colors duration-fast ease-out-quart after:absolute after:-inset-x-2 after:-inset-y-2.5 after:content-[''] hover:bg-surface-elevated focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey"
        >
          {undoLabel}
        </button>
      ) : null}
    </div>
  );
}

export { SetlistRowLine };
