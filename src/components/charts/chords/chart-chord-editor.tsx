import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { useGetChartReadings } from "@/api/chart-readings/get";
import { useEditChartChords, useSetChartKey } from "@/api/chart-readings/put";
import { ChartPage } from "@/components/charts/chart-page";
import { KeyChips } from "@/components/songs/key-chips";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toChartLabel } from "@/lib/chords/chart-key";
import { isChord } from "@/lib/chords/chord";
import { pluralize } from "@/lib/pluralize";
import type { SongFile } from "@/types";
import type { ChartBox, ChartChord, ChartChordEdit } from "@/types/chart-reading";
import { ChordPicker } from "./chord-picker";

interface ChartChordEditorProps {
  file: SongFile;
  url: string;
  onClose: () => void;
}

type PlacedChord = { page: number; box: ChartBox };

const MAX_PAGE_WIDTH = 800;

/** Asks which key a chart is written in when its name and its chords disagree, and lets a person change it later. */
function ChartKeyQuestion({ file }: { file: SongFile }) {
  const [isPicking, setIsPicking] = useState(false);
  const { mutate: saveKey, isPending } = useSetChartKey();
  const isAsking = Boolean(file.reading?.needsKeyCheck);
  const readKey = file.reading?.key ? toChartLabel(file.reading.key) : null;

  const handlePick = (musicalKey: string) => {
    saveKey(
      { songFileId: file.id, musicalKey },
      {
        onSuccess: () => setIsPicking(false),
        onError: () => toast.error("Couldn't save the key"),
      },
    );
  };

  return (
    <div className="flex flex-col gap-2 border-b border-hairline px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={isAsking ? "text-body text-honey" : "text-body text-fg-muted"}>
          {isAsking
            ? `This chart is filed under ${file.musicalKey}, but the chords on the page look like ${file.reading?.key}. Which key is the page written in?`
            : `The page is written in ${file.musicalKey ?? "an unknown key"}`}
        </p>
        <div className="flex items-center gap-1.5">
          {isAsking && readKey ? (
            <Button type="button" disabled={isPending} onClick={() => handlePick(readKey)}>
              {readKey}
            </Button>
          ) : null}
          {isAsking && file.musicalKey ? (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => handlePick(file.musicalKey as string)}
            >
              {file.musicalKey}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            aria-expanded={isPicking}
            onClick={() => setIsPicking((isOpen) => !isOpen)}
          >
            {isAsking ? "Another key" : "Not right?"}
          </Button>
        </div>
      </div>
      {isAsking ? (
        <p className="text-label text-fg-dim">
          This doesn&apos;t change the chords. Once you answer, you can show the chart in any key.
          Setlists that use it as {file.musicalKey} follow your answer.
        </p>
      ) : null}
      {isPicking && !isAsking ? (
        <p className="text-label text-fg-dim">
          Pick the key the page is written in. This doesn&apos;t change the chords. To see it in
          another key, close this and tap a key above the chart.
        </p>
      ) : null}
      {isPicking ? (
        <KeyChips
          selectedKey={file.musicalKey ?? ""}
          onSelect={handlePick}
          chartCounts={{}}
          disabled={isPending}
        />
      ) : null}
    </div>
  );
}

/** Edits one chord's name; the chord it opens with is only a suggestion until it is saved. */
function ChordForm({
  chord,
  isNew,
  onSave,
  onRemove,
  onCancel,
}: {
  chord: string;
  isNew: boolean;
  onSave: (chord: string) => void;
  onRemove?: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(chord);
  const isValid = isChord(name);

  const handleSubmit = (eventArgs: FormEvent) => {
    eventArgs.preventDefault();

    if (isValid) {
      onSave(name.trim());
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Chord"
          value={name}
          maxLength={20}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="F#m7"
          onChange={(eventArgs) => setName(eventArgs.target.value)}
          className="w-32 font-mono"
        />
        <Button type="submit" disabled={!isValid}>
          {isNew ? "Add" : name.trim() === chord ? "Looks right" : "Save"}
        </Button>
        {onRemove ? (
          <Button type="button" variant="destructive" onClick={onRemove}>
            Not a chord
          </Button>
        ) : null}
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {name && !isValid ? (
        <p className="text-label text-coral">Write a chord such as G, F#m7 or D/F#.</p>
      ) : null}
    </form>
  );
}

/** Full-screen view of a chart with every chord that was found, to answer the unsure ones and fix or add others. */
function ChartChordEditor({ file, url, onClose }: ChartChordEditorProps) {
  const songFileIds = useMemo(() => [file.id], [file.id]);
  const { readingsByFileId } = useGetChartReadings({ songFileIds });
  const { mutateAsync: saveEdits } = useEditChartChords();
  const [selectedId, setSelectedId] = useState<string>();
  const [isPlacing, setIsPlacing] = useState(false);
  const [placed, setPlaced] = useState<PlacedChord>();
  const [pageArea, setPageArea] = useState<HTMLDivElement | null>(null);
  const [pageWidth, setPageWidth] = useState(MAX_PAGE_WIDTH);
  const pages = readingsByFileId.get(file.id)?.pages ?? [];
  const chords = pages.flatMap((page) => page.chords);
  const unsure = chords.filter((chord) => !chord.isSure);
  const selected = chords.find((chord) => chord.id === selectedId);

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

  const save = useCallback(
    (edits: ChartChordEdit[]) => {
      // The callbacks of mutate only run for the last of several quick answers, so an earlier failure would go unsaid.
      saveEdits({ songFileId: file.id, edits }).catch(() =>
        toast.error("Couldn't save. Try again."),
      );
    },
    [saveEdits, file.id],
  );

  const stopPlacing = () => {
    setIsPlacing(false);
    setPlaced(undefined);
  };

  /** Goes on to the next chord to check, so a run of them takes one tap each. */
  const selectNext = (answeredId: string) => {
    const from = unsure.findIndex((chord) => chord.id === answeredId);
    const next = unsure[from + 1] ?? unsure.find((chord) => chord.id !== answeredId);

    setSelectedId(from === -1 ? undefined : next?.id);
  };

  const handleSaveSelected = (chord: ChartChord, name: string) => {
    save([
      name === chord.chord
        ? { type: "confirm", id: chord.id }
        : { type: "rename", id: chord.id, chord: name },
    ]);
    selectNext(chord.id);
  };

  const renderControls = () => {
    if (placed) {
      return (
        <ChordForm
          key="placed"
          chord=""
          isNew
          onSave={(chord) => {
            save([{ type: "add", chord, ...placed }]);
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
          <Button type="button" variant="ghost" onClick={stopPlacing}>
            Cancel
          </Button>
        </div>
      );
    }

    if (selected) {
      return (
        <ChordForm
          key={selected.id}
          chord={selected.chord}
          isNew={false}
          onSave={(name) => handleSaveSelected(selected, name)}
          onRemove={() => {
            save([{ type: "remove", id: selected.id }]);
            selectNext(selected.id);
          }}
          onCancel={() => setSelectedId(undefined)}
        />
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body text-fg-muted">
          {unsure.length > 0
            ? `${pluralize(unsure.length, "chord")} to check, in orange.`
            : "Tap a chord to fix it."}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="ghost" onClick={() => setIsPlacing(true)}>
            Add a chord
          </Button>
          {unsure.length > 0 ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={!unsure.some((chord) => isChord(chord.chord))}
                onClick={() => save(unsure.map(({ id }) => ({ type: "confirm", id })))}
              >
                All look right
              </Button>
              <Button type="button" onClick={() => setSelectedId(unsure[0].id)}>
                Check one by one
              </Button>
            </>
          ) : (
            <Button type="button" onClick={onClose}>
              Done
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="fixed inset-0 m-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-background p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <DialogHeader className="border-b border-hairline px-4 py-3 pr-14">
          <DialogTitle>Chords on this chart</DialogTitle>
          <DialogDescription className="truncate">{file.name}</DialogDescription>
        </DialogHeader>
        <ChartKeyQuestion file={file} />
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
              >
                <ChordPicker
                  chords={pageChords}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onPlace={isPlacing ? (box) => setPlaced({ page, box }) : undefined}
                />
              </ChartPage>
            ))}
          </div>
        </div>
        <div className="border-t border-hairline bg-surface-overlay px-4 py-3">
          {renderControls()}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { ChartChordEditor };
