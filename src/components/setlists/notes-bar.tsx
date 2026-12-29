import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SectionOrderDisplay } from "@/components/songs/section-order-display";
import { SectionOrder } from "@/types";

interface NotesBarProps {
  notes?: string;
  songTitle: string;
  className?: string;
  sectionOrder?: SectionOrder;
  /** What the chart has to say about its key; it takes the place of the title. */
  notice?: ReactNode;
}

export function NotesBar({
  notes,
  songTitle,
  className,
  sectionOrder,
  notice,
}: NotesBarProps) {
  const hasOrder = sectionOrder && sectionOrder.length > 0;
  const hasNotes = Boolean(notes);

  if (!hasOrder && !hasNotes && !notice) return null;

  return (
    <div className={cn("absolute inset-x-0 bottom-0 z-50", className)}>
      <div className="mx-auto mb-4 max-w-2xl px-4 max-[559px]:mb-0 max-[559px]:px-2">
        <div className="rounded-md border border-hairline bg-surface-overlay px-4 py-3">
          {notice ? (
            <div
              className={cn(
                "-my-1.5",
                // The team's own words are no part of what the app has to say.
                (hasOrder || hasNotes) && "mb-2.5 border-b border-hairline pb-1",
              )}
            >
              {notice}
            </div>
          ) : (
            <p className="mb-1 truncate text-xs text-white/70">{songTitle}</p>
          )}
          {hasOrder && (
            <SectionOrderDisplay
              order={sectionOrder}
              className="mb-1 text-[11px] text-white"
              aria-label="Section order"
            />
          )}
          {hasNotes && (
            <>
              <p className="text-label text-fg-muted">Notes</p>
              <p className="text-sm leading-relaxed text-white whitespace-pre-wrap">
                {notes}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
