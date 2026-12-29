import { cn } from "@/lib/utils";

interface SetlistRowLineProps {
  text: string;
  /** The song can't be played like this. */
  isAlert?: boolean;
  /** Someone else did this and the person has seen it. */
  isOld?: boolean;
  /** Names what a tap does about it. */
  actionLabel?: string;
  onAction?: () => void;
}

/** Says one thing about a song in a setlist, with what to do about it beside it. */
function SetlistRowLine({ text, isAlert, isOld, actionLabel, onAction }: SetlistRowLineProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <p
        role="status"
        className={cn(
          "text-pretty text-body leading-snug",
          isAlert ? "text-coral" : isOld ? "text-fg-muted" : "text-fg",
        )}
      >
        {text}
      </p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          // Reaches 44px for a finger without making the row taller.
          className="relative whitespace-nowrap rounded-sm border border-hairline-strong px-2.5 py-1 text-label text-fg transition-colors duration-fast ease-out-quart after:absolute after:-inset-x-2 after:-inset-y-2.5 after:content-[''] hover:bg-surface-elevated focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export { SetlistRowLine };
