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
import { ChordPicker } from "./chord-picker";

interface ChartChordEditorProps {
  file: Pick<SongFile, "id" | "name">;
  url: string;
  /** The move the chart is shown with behind this screen, to say what an answer turns into. */
  shift?: KeyShift;
  onClose: () => void;
  songTitle?: string;
  /** Says which of several charts this is. */
  progress?: string;
  /** Goes on to the next chart that has chords to check; missing on the last one. */
  onNext?: () => void;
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
function groupUnsure(chords: ChartChord[], isOneByOne: boolean): ChartChord[][] {
  const unsure = chords.filter((chord) => !chord.isSure);
  const leftOver = unsure.filter((chord) => chord.printed);
  const groups = new Map<string, ChartChord[]>();

  unsure
    .filter((chord) => isOneByOne || !chord.printed)
    .forEach((chord) => {
      const name = chord.printed ? chord.id : chord.chord;

      groups.set(name, [...(groups.get(name) ?? []), chord]);
    });

  return [...(isOneByOne || leftOver.length === 0 ? [] : [leftOver]), ...groups.values()];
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
  progress,
  onNext,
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
  const [isOneByOne, setIsOneByOne] = useState(false);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placed, setPlaced] = useState<PlacedChord>();
  const hasTypedRef = useRef(false);
  const [pictures, setPictures] = useState<Record<number, string>>({});
  const [pageArea, setPageArea] = useState<HTMLDivElement | null>(null);
  const [pageWidth, setPageWidth] = useState(MAX_PAGE_WIDTH);
  const reading = readingsByFileId.get(file.id);
  const pages = useMemo(() => reading?.pages ?? [], [reading]);
  const chords = useMemo(() => pages.flatMap((page) => page.chords), [pages]);
  // The screen keeps the name it opened with, even after the last question.
  const [isCheck, setIsCheck] = useState(false);

  if (!isCheck && chords.some(({ isSure }) => !isSure)) {
    setIsCheck(true);
  }

  const questions = useMemo(
    () =>
      groupUnsure(
        chords.filter(({ id }) => !skippedIds.includes(id)),
        isOneByOne,
      ),
    [chords, skippedIds, isOneByOne],
  );
  const question = questions[0];
  const lastCount = answers.at(-1)?.count ?? 0;
  const askedCount = answers.filter(({ isWhole }) => isWhole).length;
  const fixing = chords.filter((chord) => fixingIds.includes(chord.id));
  const focused = fixing.length > 0 ? fixing : question;
  const focusedIds = useMemo(
    () => (focused ? new Set(focused.map(({ id }) => id)) : undefined),
    [focused],
  );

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
        ? "Saving for everyone."
        : "You're offline, so this isn't saved yet. Keep the app open.";
    }

    return answers.length > 0
      ? "Saved for everyone. Tap a chord to change it."
      : "Tap a chord to fix it.";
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
          onSplit={
            question.length > 1 && question[0].printed ? () => setIsOneByOne(true) : undefined
          }
          onBack={answers.length > 0 ? undoAnswer : undefined}
        />
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-body text-fg-muted">
          {describeRest()}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {answers.length > 0 ? (
            <Button type="button" variant="outline" className="h-11" onClick={undoAnswer}>
              {lastCount > 1 ? `Undo all ${lastCount}` : "Undo"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            onClick={() => setIsPlacing(true)}
          >
            Add a chord
          </Button>
          <Button type="button" className="h-11" onClick={onNext ?? onClose}>
            {onNext ? "Next chart" : "Done"}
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
      >
        <DialogHeader className="border-b border-hairline px-4 py-3 pr-14">
          <DialogTitle className="truncate">
            {isCheck ? "Check chords" : "Fix chords"}
            {songTitle ? <span className="text-fg-muted"> · {songTitle}</span> : null}
          </DialogTitle>
          <DialogDescription>
            {progress
              ? `Chart ${progress}. Changes here are for everyone.`
              : "Changes here are for everyone."}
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
                <ChordPicker
                  chords={pageChords}
                  focusedIds={focusedIds}
                  // A tap on empty paper is a slip, and so is one that would drop a name that is being typed.
                  onSelect={(chordId) =>
                    chordId && !placed && !hasTypedRef.current && openFix([chordId])
                  }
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
