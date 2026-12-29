import type { CSSProperties, ReactNode } from "react";
import { ChevronDownIcon, StickyNoteIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionOrderDisplay } from "@/components/songs/section-order-display";
import type { SectionOrder } from "@/types";

const NOTES_HIDDEN_KEY = "chart-notes:hidden";

interface NotesBarProps {
  notes?: string;
  className?: string;
  style?: CSSProperties;
  sectionOrder?: SectionOrder;
  /** What the chart has to say about its key. */
  notice?: ReactNode;
  /** Leaves only the notice, which is not the person's to put away. */
  isHidden: boolean;
  onHide: () => void;
  /** Opens where the notes are written; missing where there is no setlist to write them for. */
  onEdit?: () => void;
}

interface NotesButtonProps {
  /** Without notes there is only a section order behind the button. */
  hasNotes: boolean;
  /** On a phone a notice takes the place right above the key. */
  isAboveBar: boolean;
  /** They changed since this person last read them. */
  isNew?: boolean;
  onClick: () => void;
}

/** Says whether notes were put away on this device; Safari throws on storage access in some private modes. */
function readNotesHidden(): boolean {
  try {
    return window.localStorage.getItem(NOTES_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Remembers on this device whether notes are put away. */
function saveNotesHidden(isHidden: boolean): void {
  try {
    window.localStorage.setItem(NOTES_HIDDEN_KEY, isHidden ? "1" : "0");
  } catch {
    // The choice just lasts until the page closes.
  }
}

/** Shows a song's notes and section order under its chart. */
function NotesBar({ notes, className, style, sectionOrder, notice, isHidden, onHide, onEdit }: NotesBarProps) {
  const hasOrder = !isHidden && Boolean(sectionOrder?.length);
  const hasNotes = !isHidden && Boolean(notes);

  if (!hasOrder && !hasNotes && !notice) {
    return null;
  }

  return (
    <div className={cn("absolute inset-x-0 bottom-0 z-50", className)} style={style}>
      <div className="mx-auto mb-3 max-w-2xl px-4 max-[559px]:mb-0 max-[559px]:px-2">
        <div className="rounded-xl border border-hairline bg-surface-overlay shadow-ambient-modal">
          {/* As tall as the key beside it. */}
          {notice ? <div className="px-3 py-[5px]">{notice}</div> : null}
          {hasOrder || hasNotes ? (
            <div
              // The team's own words are no part of what the app has to say.
              className={cn(notice && "border-t border-hairline")}
            >
              <div className="flex items-start gap-1 pl-3">
                <div className="max-h-[15dvh] min-w-0 flex-1 overflow-y-auto overscroll-contain py-2.5">
                  {hasOrder ? (
                    <SectionOrderDisplay order={sectionOrder} aria-label="Section order" />
                  ) : (
                    <p className="text-label leading-6 text-fg-muted">Notes</p>
                  )}
                </div>
                {onEdit ? (
                  <button
                    type="button"
                    aria-label={notes ? "Edit notes" : "Edit section order"}
                    onClick={onEdit}
                    className="inline-flex h-11 shrink-0 items-center rounded-md px-2.5 text-body text-fg-muted transition-colors duration-fast ease-out-quart hover:text-fg focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-honey"
                  >
                    Edit
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={notes ? "Hide notes" : "Hide section order"}
                  onClick={onHide}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-fast ease-out-quart hover:text-fg focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-honey"
                >
                  <ChevronDownIcon className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
              {hasNotes ? (
                <div className="max-h-[24dvh] overflow-y-auto overscroll-contain px-3 pb-3">
                  {hasOrder ? <p className="mb-1 text-label text-fg-muted">Notes</p> : null}
                  <p className="whitespace-pre-wrap text-body leading-snug text-fg wrap-anywhere">
                    {notes?.trim()}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Brings back the notes someone put away; it sits above the key and fades with the other buttons. */
function NotesButton({ hasNotes, isAboveBar, isNew = false, onClick }: NotesButtonProps) {
  return (
    <button
      type="button"
      aria-label={`Show ${isNew ? "new " : ""}${hasNotes ? "notes" : "section order"}`}
      onClick={onClick}
      className={cn(
        "absolute bottom-[76px] left-2 z-60 inline-flex h-11 items-center gap-1.5 rounded-xl border border-hairline bg-surface-overlay px-3 text-body shadow-ambient-low transition-[opacity,transform] duration-fast ease-out-quart active:scale-[0.96] group-data-resting/viewer:pointer-events-none group-data-resting/viewer:opacity-0",
        isNew ? "text-fg" : "text-fg-muted",
        isAboveBar && "max-[559px]:hidden",
      )}
    >
      <StickyNoteIcon className="h-4 w-4" strokeWidth={1.75} />
      {isNew ? `New ${hasNotes ? "notes" : "order"}` : hasNotes ? "Notes" : "Order"}
    </button>
  );
}

export { NotesBar, NotesButton, readNotesHidden, saveNotesHidden };
