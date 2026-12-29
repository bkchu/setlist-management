import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useGetChartReadings } from "@/api/chart-readings/get";
import { useEditChartChords, usePendingChordEdits } from "@/api/chart-readings/put";
import { ChartPage } from "@/components/charts/chart-page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { KeyShift } from "@/lib/chords/chord";
import { listUndoEdits } from "@/lib/chords/put-chord-back";
import type { RestoreEdit } from "@/lib/chords/put-chord-back";
import { pluralize } from "@/lib/pluralize";
import { useIsOnline } from "@/hooks/use-is-online";
import { cn, isImage } from "@/lib/utils";
import type { SongFile } from "@/types";
import type { ChartBox, ChartChord, ChartChordEdit } from "@/types/chart-reading";
import { ChordFix, ChordQuestion } from "./chord-check";
import { ChordLayer } from "./chord-layer";
import { ChordPicker } from "./chord-picker";

interface ChartChordEditorProps {
  file: Pick<SongFile, "id" | "name">;
  url: string;
  /** The move the chart is shown with behind this screen, to say what an answer turns into. */
  shift?: KeyShift;
  onClose: () => void;
  songTitle?: string;
  /** Where to put the screen in the page, for a viewer that may be fullscreen. */
  container?: HTMLElement | null;
}

type PlacedChord = { page: number; box: ChartBox };
/** One answer, with what it takes to undo it. */
type Answer = {
  /** How many chords it was about. */
  count: number;
  before: RestoreEdit[];
  skippedIds: string[];
  /** It settled a whole question, not one chord out of several. */
  isWhole: boolean;
};

const MAX_PAGE_WIDTH = 800;
const MAX_SUGGESTIONS = 8;

/** Groups the unsure chords into questions: one for all that were left in another key, then one for each name. */
function groupUnsure(chords: ChartChord[]): ChartChord[][] {
  const unsure = chords.filter((chord) => !chord.isSure);
  const leftOver = unsure.filter((chord) => chord.printed);
  const groups = new Map<string, ChartChord[]>();

  unsure
    .filter((chord) => !chord.printed)
    .forEach((chord) => groups.set(chord.chord, [...(groups.get(chord.chord) ?? []), chord]));

  return [...(leftOver.length > 0 ? [leftOver] : []), ...groups.values()];
}

/** Lists what a chord may be instead: what is printed there, then the chart's chords by how often they come. */
function listSuggestions(chords: ChartChord[], without: ChartChord[]): string[] {
  const printed = without.flatMap((chord) => chord.printed ?? []);
  const counts = new Map<string, number>(
    new Set(printed).size === 1 ? [[printed[0], Infinity]] : [],
  );

  chords
    .filter(({ chord, isSure }) => isSure && !without.some((other) => other.chord === chord))
    .forEach(({ chord }) => counts.set(chord, (counts.get(chord) ?? 0) + 1));

  return [...counts]
    .sort(([, first], [, second]) => second - first)
    .slice(0, MAX_SUGGESTIONS)
    .map(([chord]) => chord);
}

/** Full-screen view of a chart that asks about each unsure chord, then lets a person fix or add any other. */
function ChartChordEditor({
  file,
  url,
  shift,
  onClose,
  songTitle,
  container,
}: ChartChordEditorProps) {
  const songFileIds = useMemo(() => [file.id], [file.id]);
  const { readingsByFileId } = useGetChartReadings({ songFileIds });
  const { mutateAsync: saveEdits } = useEditChartChords();
  const pendingCount = usePendingChordEdits();
  const isOnline = useIsOnline();
  const [fixingIds, setFixingIds] = useState<string[]>([]);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [wantsEditing, setWantsEditing] = useState(false);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placed, setPlaced] = useState<PlacedChord>();
  const hasTypedRef = useRef(false);
  const [pictures, setPictures] = useState<Record<number, string>>({});
  const [pageArea, setPageArea] = useState<HTMLDivElement | null>(null);
  const [pageWidth, setPageWidth] = useState(MAX_PAGE_WIDTH);
  const reading = readingsByFileId.get(file.id);
  const pages = useMemo(() => reading?.pages ?? [], [reading]);
  const chords = useMemo(() => pages.flatMap((page) => page.chords), [pages]);
  const questions = useMemo(
    () => groupUnsure(chords.filter(({ id }) => !skippedIds.includes(id))),
    [chords, skippedIds],
  );
  const question = questions[0];
  // Whoever came to answer questions is done after them; whoever found none came to change something.
  const isEditing =
    wantsEditing || (!question && answers.length === 0 && chords.every(({ isSure }) => isSure));
  const lastCount = answers.at(-1)?.count ?? 0;
  const askedCount = answers.filter(({ isWhole }) => isWhole).length;
  const fixing = chords.filter((chord) => fixingIds.includes(chord.id));
  const focused = fixing.length > 0 ? fixing : question;
  const isAtRest = !focused && !isPlacing && !placed;
  const focusedIds = useMemo(
    () => (focused ? new Set(focused.map(({ id }) => id)) : undefined),
    [focused],
  );

  // A message from the page behind would lie over the question.
  useEffect(() => {
    toast.dismiss();
  }, []);

  useEffect(() => {
    if (!pageArea || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const observer = new ResizeObserver(([entry]) =>
      setPageWidth(Math.min(MAX_PAGE_WIDTH, Math.round(entry.contentRect.width))),
    );

    observer.observe(pageArea);

    return () => observer.disconnect();
  }, [pageArea]);

  const getPageUrl = (chord: ChartChord) => {
    const page = pages.find((candidate) => candidate.chords.some(({ id }) => id === chord.id));

    return isImage(file.name) ? url : pictures[page?.page ?? 0];
  };

  const save = useCallback(
    (edits: ChartChordEdit[], saved?: Answer) => {
      // The callbacks of mutate only run for the last of several quick answers, so an earlier failure would go unsaid.
      saveEdits({ songFileId: file.id, edits }).catch(() => {
        // Its question comes back, and an answer nobody has can't be taken back.
        setAnswers((earlier) => earlier.filter((answered) => answered !== saved));
        toast.error("Couldn't save the chords. Try again.");
      });
    },
    [saveEdits, file.id],
  );

  const stopPlacing = () => {
    hasTypedRef.current = false;
    setIsPlacing(false);
    setPlaced(undefined);
  };

  const openFix = (chordIds: string[]) => {
    hasTypedRef.current = false;
    setFixingIds(chordIds);
  };

  /** Saves an answer about some chords, or skips them when there is nothing to save, and remembers how they were. */
  const answer = (answered: ChartChord[], edits: ChartChordEdit[]) => {
    const ids = answered.map(({ id }) => id);
    const isSkip = edits.length === 0;
    const given: Answer = {
      count: ids.length,
      before: listUndoEdits(pages, edits),
      skippedIds: isSkip ? ids : [],
      isWhole: Boolean(question?.every(({ id }) => ids.includes(id))),
    };

    setAnswers((earlier) => [...earlier, given]);
    setSkippedIds((skipped) => (isSkip ? [...skipped, ...ids] : skipped));
    openFix([]);

    if (!isSkip) {
      save(edits, given);
    }
  };

  const undoAnswer = () => {
    const last = answers.at(-1);

    if (!last) {
      return;
    }

    setAnswers((earlier) => earlier.slice(0, -1));
    setSkippedIds((skipped) => skipped.filter((id) => !last.skippedIds.includes(id)));
    openFix([]);

    if (last.before.length > 0) {
      save(last.before);
    }
  };

  /** Says what a tap does now, and who sees what was done. */
  const describeRest = () => {
    const unsureCount = chords.filter(({ isSure }) => !isSure).length;

    if (unsureCount > 0) {
      return `${pluralize(unsureCount, "chord")} still marked "?". Tap one to fix it.`;
    }

    if (pendingCount > 0) {
      return isOnline
        ? "Saving."
        : "You're offline, so this isn't saved yet. Keep the app open.";
    }

    if (chords.length === 0) {
      return "No chords yet.";
    }

    const invitation = isEditing ? "Tap a chord to change it." : "";

    return answers.length > 0 ? `Saved. ${invitation}`.trim() : invitation;
  };

  const renderControls = () => {
    if (placed) {
      return (
        <ChordFix
          key="placed"
          chords={[]}
          suggestions={listSuggestions(chords, [])}
          shift={shift}
          getPageUrl={getPageUrl}
          onType={(name) => (hasTypedRef.current = Boolean(name))}
          onSave={(chord) => {
            save([{ type: "add", chord, ...placed }]);
            // The server names the new chord, so nothing before it can be taken back in the right order.
            setAnswers([]);
            stopPlacing();
          }}
          onCancel={stopPlacing}
        />
      );
    }

    if (isPlacing) {
      return (
        <div className="flex items-center justify-between gap-2">
          <p className="text-body text-fg">Tap the chart where the chord is.</p>
          <Button type="button" variant="ghost" className="h-11" onClick={stopPlacing}>
            Cancel
          </Button>
        </div>
      );
    }

    if (fixing.length > 0) {
      return (
        <ChordFix
          key={fixingIds.join()}
          chords={fixing}
          suggestions={listSuggestions(chords, fixing)}
          shift={shift}
          getPageUrl={getPageUrl}
          onType={(name) => (hasTypedRef.current = Boolean(name))}
          onSave={(name) =>
            answer(
              fixing,
              fixing.map(({ id }) => ({ type: "rename", id, chord: name })),
            )
          }
          onRemove={() =>
            answer(
              fixing,
              fixing.map(({ id }) => ({ type: "remove", id })),
            )
          }
          onCancel={() => openFix([])}
        />
      );
    }

    if (question) {
      return (
        <ChordQuestion
          chords={question}
          pageKey={reading?.key}
          shift={shift}
          progress={
            askedCount + questions.length > 1
              ? `${askedCount + 1} of ${askedCount + questions.length}`
              : undefined
          }
          getPageUrl={getPageUrl}
          onConfirm={() =>
            answer(
              question,
              question.map(({ id }) => ({ type: "confirm", id })),
            )
          }
          onKeepPrinted={() =>
            answer(
              question,
              question.map(({ id, chord, printed }) => ({
                type: "rename",
                id,
                chord: printed ?? chord,
              })),
            )
          }
          onFix={(wrong) => openFix(wrong.map(({ id }) => id))}
          onSkip={() => answer(question, [])}
          onBack={answers.length > 0 ? undoAnswer : undefined}
        />
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-body text-fg">
          {describeRest()}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {answers.length > 0 ? (
            <Button type="button" variant="ghost" className="h-11 text-fg" onClick={undoAnswer}>
              {lastCount > 1 ? `Undo all ${lastCount}` : "Undo"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className="h-11 text-fg"
            onClick={() => (isEditing ? setIsPlacing(true) : setWantsEditing(true))}
          >
            {isEditing ? "Add a chord" : "Change a chord"}
          </Button>
          <Button type="button" variant="outline" className="h-11" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        container={container}
        className={cn(
          "fixed inset-0 z-70 m-0 flex w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-background p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]",
          // The viewer is already as tall as the part of the screen the keyboard leaves free.
          container ? "h-full" : "h-dvh",
        )}
        // "Done" is there then, and one way out is enough.
        closeProps={isAtRest ? { className: "hidden" } : undefined}
      >
        <DialogHeader className="border-b border-hairline px-4 py-3 pr-14">
          <DialogTitle className="truncate">
            Check chords
            {songTitle ? <span className="text-fg-muted"> · {songTitle}</span> : null}
          </DialogTitle>
          <DialogDescription className="whitespace-pre-line leading-snug">
            {"This is the original chart.\nThe whole team sees these changes."}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface-sunken p-3">
          <div ref={setPageArea} className="flex flex-col items-center gap-3">
            {pages.map(({ page, chords: pageChords }) => (
              <ChartPage
                key={page}
                name={file.name}
                url={url}
                pageNumber={page}
                pdfWidth={pageWidth}
                imageClassName="h-auto w-full max-w-[800px]"
                onPicture={(picture) => setPictures((known) => ({ ...known, [page]: picture }))}
              >
                {/* A settled chord shows the way everyone will see it. */}
                <ChordLayer chords={pageChords.filter(({ isSure }) => isSure)} />
                <ChordPicker
                  // Until someone wants to change more, only the doubted chords take a tap.
                  chords={isEditing ? pageChords : pageChords.filter(({ isSure }) => !isSure)}
                  focusedIds={focusedIds}
                  onSelect={(chordId) => {
                    // A tap on empty paper is a slip, and so is one that would drop a name that is being typed.
                    if (chordId && !placed && !hasTypedRef.current) {
                      setWantsEditing(isEditing);
                      openFix([chordId]);
                    }
                  }}
                  onPlace={isPlacing && !placed ? (box) => setPlaced({ page, box }) : undefined}
                  placedBox={placed?.page === page ? placed.box : undefined}
                />
              </ChartPage>
            ))}
          </div>
        </div>
        <div className="border-t border-hairline bg-surface-overlay px-4 py-3">
          <div className="mx-auto max-w-[800px]">{renderControls()}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { ChartChordEditor };
