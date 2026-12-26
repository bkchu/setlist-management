import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SectionOrderDisplay } from "@/components/songs/section-order-display";
import { SectionOrder } from "@/types";

interface NotesBarProps {
  notes?: string;
  songTitle: string;
  className?: string;
  sectionOrder?: SectionOrder;
  /** Says what key the chart is in when that is not simply the team's. */
  keyMessage?: string;
  /** The one thing to do about what the key message says. */
  keyAction?: { label: string; onSelect: () => void };
}

export function NotesBar({
  notes,
  songTitle,
  className,
  sectionOrder,
  keyMessage,
  keyAction,
}: NotesBarProps) {
  const hasOrder = sectionOrder && sectionOrder.length > 0;
  const hasNotes = Boolean(notes);

  if (!hasOrder && !hasNotes && !keyMessage) return null;

  return (
    <div className={cn("absolute inset-x-0 bottom-0 z-50", className)}>
      <div className="mx-auto mb-4 max-w-2xl px-4">
        <div className="rounded-md border border-hairline bg-surface-overlay px-4 py-3">
          {keyMessage ? (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-3 gap-y-3",
                (hasOrder || hasNotes) && "mb-1.5",
              )}
            >
              <p role="status" className="min-w-40 flex-1 text-sm text-honey">
                {keyMessage}
              </p>
              {keyAction ? (
                <Button
                  type="button"
                  variant="outline"
                  className="-my-1.5 shrink-0"
                  onClick={keyAction.onSelect}
                >
                  {keyAction.label}
                </Button>
              ) : null}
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
            <p className="text-sm leading-relaxed text-white whitespace-pre-wrap">
              {notes}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
