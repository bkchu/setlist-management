import { useId, useState } from "react";
import { ChevronDownIcon, PlayIcon, StickyNoteIcon } from "lucide-react";
import { SectionOrderDisplay } from "@/components/songs/section-order-display";
import type { SongNotes } from "@/lib/song-notes";
import { formatVideoTime } from "@/lib/song-video";
import { cn } from "@/lib/utils";
import type { SongVideo } from "@/types";

interface SetlistRowExtrasProps {
  video?: SongVideo;
  onWatch: () => void;
  notes?: SongNotes;
  /** The notes changed since this person last read them. */
  hasNewNotes: boolean;
  onReadNotes: () => void;
  onEditNotes: () => void;
}

// Reaches 44px for a finger without making the row taller.
const QUIET_BUTTON =
  "relative inline-flex items-center gap-1.5 rounded-sm text-body leading-snug transition-colors duration-fast ease-out-quart after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] hover:text-honey focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey";

/** Holds what a song comes with, on one line: its video, and its notes, which open below when asked for. */
function SetlistRowExtras({
  video,
  onWatch,
  notes,
  hasNewNotes,
  onReadNotes,
  onEditNotes,
}: SetlistRowExtrasProps) {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const name = notes?.notes ? "notes" : "order";

  if (!video && !notes) {
    return null;
  }

  const handleToggle = () => {
    setIsOpen(!isOpen);

    if (!isOpen) {
      onReadNotes();
    }
  };

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {video ? (
          <button type="button" onClick={onWatch} className={cn(QUIET_BUTTON, "text-fg")}>
            <PlayIcon className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.75} />
            {video.startSeconds > 0
              ? `Watch from ${formatVideoTime(video.startSeconds)}`
              : "Watch the video"}
          </button>
        ) : null}
        {notes ? (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panelId}
            onClick={handleToggle}
            className={cn(QUIET_BUTTON, hasNewNotes ? "text-fg" : "text-fg-muted")}
          >
            <StickyNoteIcon className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            {hasNewNotes ? `New ${name}` : name === "notes" ? "Notes" : "Order"}
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "h-3 w-3 shrink-0 transition-transform duration-fast ease-out-quart motion-reduce:transition-none",
                isOpen && "rotate-180",
              )}
              strokeWidth={1.75}
            />
          </button>
        ) : null}
      </div>
      {notes ? (
        <div
          id={panelId}
          inert={!isOpen}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-200 ease-out-quart motion-reduce:transition-none",
            isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col items-start gap-2.5 pb-1 pt-3">
              <SectionOrderDisplay order={notes.sectionOrder} aria-label="Section order" />
              {notes.notes ? (
                <p className="max-w-prose whitespace-pre-line text-pretty text-body text-fg wrap-anywhere">
                  {notes.notes}
                </p>
              ) : null}
              <button
                type="button"
                onClick={onEditNotes}
                className={cn(QUIET_BUTTON, "my-1 text-fg-muted")}
              >
                Edit {name}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export { SetlistRowExtras };
