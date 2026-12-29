import { useId, useState } from "react";
import { SectionOrderDisplay } from "@/components/songs/section-order-display";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDayWithYear } from "@/lib/dates";
import { MAX_NOTES_LENGTH } from "@/lib/limits";
import { findSectionOrder } from "@/lib/song-notes";
import type { LastNotes, SongNotes } from "@/lib/song-notes";
import { normalizeSectionOrder } from "@/types";
import type { SectionOrder } from "@/types";

interface SongNotesFieldProps {
  value: SongNotes;
  onChange: (value: SongNotes) => void;
  /** The order saved with the song itself. */
  defaultOrder?: SectionOrder;
  /** What was noted for the song in an earlier setlist, offered while there are no notes here. */
  lastNotes?: LastNotes;
  autoFocus?: boolean;
}

/** Takes a song's notes for one setlist and the order its parts are played in, which can be typed as part of the notes. */
function SongNotesField({ value, onChange, defaultOrder, lastNotes, autoFocus }: SongNotesFieldProps) {
  const notesId = useId();
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const { notes, sectionOrder } = value;
  const typed = findSectionOrder(notes);
  const hasOrder = sectionOrder.length > 0;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={notesId}>Notes</Label>
        <Textarea
          id={notesId}
          maxLength={MAX_NOTES_LENGTH}
          value={notes}
          onChange={(eventArgs) => onChange({ ...value, notes: eventArgs.target.value })}
          placeholder="Start with keys only, or v1 c v2 c b x3 c"
          aria-describedby={`${notesId}-help`}
          autoFocus={autoFocus}
          className="field-sizing-content max-h-[40dvh] min-h-[72px] resize-none"
        />
        {typed ? (
          <div className="flex flex-col items-start gap-2.5 rounded-md border border-hairline p-3">
            <SectionOrderDisplay order={typed.sectionOrder} aria-label="The order in your notes" />
            <Button type="button" variant="outline" size="sm" onClick={() => onChange(typed)}>
              Use as section order
            </Button>
          </div>
        ) : null}
        {lastNotes && !notes.trim() ? (
          <div className="flex flex-col items-start gap-2">
            <p className="line-clamp-2 whitespace-pre-line text-body leading-snug text-fg-muted wrap-anywhere">
              {lastNotes.notes}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onChange({
                  notes: lastNotes.notes,
                  sectionOrder:
                    lastNotes.sectionOrder.length > 0
                      ? normalizeSectionOrder(lastNotes.sectionOrder)
                      : sectionOrder,
                })
              }
            >
              Use the notes from {formatDayWithYear(new Date(lastNotes.date), "MMM d")}
            </Button>
          </div>
        ) : null}
        <p id={`${notesId}-help`} className="text-label text-fg-muted">
          Everyone sees these with the chart, only in this setlist.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label>Section order</Label>
          <div className="flex items-center">
            {isEditingOrder && defaultOrder?.length ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  onChange({ ...value, sectionOrder: normalizeSectionOrder(defaultOrder) })
                }
              >
                Use the song's own
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isEditingOrder}
              onClick={() => setIsEditingOrder((isEditing) => !isEditing)}
            >
              {isEditingOrder ? "Done" : hasOrder ? "Change order" : "Set order"}
            </Button>
          </div>
        </div>
        {isEditingOrder ? (
          <SectionOrderEditor
            value={sectionOrder}
            onChange={(next) => onChange({ ...value, sectionOrder: next })}
            hideHeader
          />
        ) : (
          <SectionOrderDisplay order={sectionOrder} />
        )}
      </div>
    </>
  );
}

export { SongNotesField };
