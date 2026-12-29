import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isChord, transposeChord } from "@/lib/chords/chord";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartChord } from "@/types/chart-reading";
import { ChordCloseUp } from "./chord-close-up";

type PagePicture = (chord: ChartChord) => string | undefined;

interface ChordQuestionProps {
  /** Unsure chords that share one answer: all read as the same name, or all left over from another key. */
  chords: ChartChord[];
  /** The key the page is written in, which often settles the answer. */
  pageKey?: string | null;
  /** The move the chart is shown with behind this screen. */
  shift?: KeyShift;
  /** Says which question this is; missing when there is only one. */
  progress?: string;
  getPageUrl: PagePicture;
  onConfirm: () => void;
  /** Leaves the chords as the page has them. */
  onKeepPrinted: () => void;
  /** Gets the chords that say something else. */
  onFix: (chords: ChartChord[]) => void;
  /** Asks about each chord by itself; missing when there is only one question to ask. */
  onSplit?: () => void;
  onSkip: () => void;
  /** Takes the last answer back and asks again; missing before the first answer. */
  onBack?: () => void;
}

// About two lines on a phone, which leaves most of the screen to the chart.
const SHOWN_CHANGES = 5;
// A longer list of names is not something anyone reads.
const MOST_SHOWN_NAMES = 4;
const listNames = new Intl.ListFormat("en", { type: "conjunction" });

/** Says what chords turn into in the key the chart is shown in, which is the one the person came from. */
function describeShown(names: string[], shift: KeyShift | undefined): string {
  if (!shift || names.length === 0 || !names.every(isChord)) {
    return "";
  }

  const shown = [...new Set(names.map((name) => transposeChord(name, shift)))];

  if (shown.length > MOST_SHOWN_NAMES) {
    return "";
  }

  return `In ${shift.to} ${names.length === 1 ? "it shows" : "they show"} as ${listNames.format(shown)}.`;
}

/** Groups chords by what they say now and what they would become, the most common change first. */
function groupChanges(chords: ChartChord[]): ChartChord[][] {
  const groups = new Map<string, ChartChord[]>();

  chords.forEach((chord) => {
    const change = `${chord.printed} ${chord.chord}`;

    groups.set(change, [...(groups.get(change) ?? []), chord]);
  });

  return [...groups.values()].sort((first, second) => second.length - first.length);
}

/** Tells whether every chord in a list has the same name. */
function isOneName(names: Array<string | undefined>): boolean {
  return new Set(names).size === 1;
}

/** Asks the question itself, naming what is printed when the answer would change it. */
function describeQuestion(chords: ChartChord[]): string {
  const [{ chord: name, printed }] = chords;
  const isOne = chords.length === 1;

  if (!printed) {
    return isOne ? `Is this ${name}?` : `Are these ${chords.length} all ${name}?`;
  }

  return isOneName(chords.map((chord) => chord.chord)) &&
    isOneName(chords.map((chord) => chord.printed))
    ? `Should ${isOne ? "this" : `these ${chords.length}`} ${printed} be ${name}?`
    : `These ${chords.length} chords look wrong`;
}

/** Finds the key that left over chords are still in, or undefined when they come from different ones. */
function findLeftOverKey(chords: ChartChord[], pageKey: string): string | undefined {
  const keys = new Set(
    chords.map(({ chord, printed }) => {
      const [from, to] = [chord, printed].map((name) => name?.match(/^[A-G][#b]?/)?.[0]);

      return from && to ? transposeChord(pageKey, { from, to }) : undefined;
    }),
  );

  return keys.size === 1 ? [...keys][0] : undefined;
}

/** Explains why the app doubts chords, so the answer needs no guessing. */
function describeDoubt(
  chords: ChartChord[],
  pageKey: string | null | undefined,
  shift: KeyShift | undefined,
): string {
  const [{ chord: name, printed }] = chords;

  if (printed) {
    const oldKey = pageKey ? findLeftOverKey(chords, pageKey) : undefined;
    const isOne = chords.length === 1;

    const leftOver = [
      isOne ? "this chord was" : `these ${chords.length} chords were`,
      `left in ${oldKey ?? "another key"}.`,
    ].join(" ");

    return pageKey
      ? `This is the original chart, in ${pageKey}, but ${leftOver}`
      : `${leftOver.charAt(0).toUpperCase()}${leftOver.slice(1)}`;
  }

  return [
    pageKey && `The chart is in ${pageKey}.`,
    describeShown(
      chords.map(() => name),
      shift,
    ),
    chords.length === 1 ? "" : `Tap any that aren't ${name}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Asks whether chords say what they were read as, once for all that share an answer. */
function ChordQuestion({
  chords,
  pageKey,
  shift,
  progress,
  getPageUrl,
  onConfirm,
  onKeepPrinted,
  onFix,
  onSplit,
  onSkip,
  onBack,
}: ChordQuestionProps) {
  const [isShowingAll, setIsShowingAll] = useState(false);
  const [{ chord: name, printed }] = chords;
  const isOne = chords.length === 1;
  const isMixed = chords.some(({ chord }) => chord !== name);
  const changes = isMixed ? groupChanges(chords) : [];
  // One button that hides a single change takes as much room as the change.
  const isShortened = !isShowingAll && changes.length > SHOWN_CHANGES + 1;
  const canKeep = chords.every((chord) => chord.printed && isChord(chord.printed));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-title text-fg">{describeQuestion(chords)}</h3>
        {progress ? <p className="shrink-0 text-label text-fg-muted">{progress}</p> : null}
      </div>
      <p className="text-body text-fg-muted">{describeDoubt(chords, pageKey, shift)}</p>
      {isMixed ? (
        <div className="flex max-h-[30dvh] flex-wrap items-center gap-x-5 gap-y-2 overflow-y-auto">
          {(isShortened ? changes.slice(0, SHOWN_CHANGES) : changes).map((group) => {
            const [{ id, chord: newName, printed: oldName }] = group;

            return (
              <span key={id} className="whitespace-nowrap font-mono text-title text-fg">
                <span className="text-fg-muted">{oldName} → </span>
                {newName}
                {group.length > 1 ? (
                  <span className="text-label text-fg-muted"> ×{group.length}</span>
                ) : null}
              </span>
            );
          })}
          {isShortened ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-3"
              onClick={() => setIsShowingAll(true)}
            >
              {changes.length - SHOWN_CHANGES} more
            </Button>
          ) : null}
        </div>
      ) : (
        // Rows that only fit their smallest height would let the pictures run over each other.
        <div className="grid max-h-[30dvh] auto-rows-max grid-cols-2 gap-2 overflow-y-auto sm:flex sm:flex-wrap">
          {chords.map((chord, index) => {
            const pageUrl = getPageUrl(chord);

            return (
              <button
                key={chord.id}
                type="button"
                aria-label={`Fix ${chord.chord}, ${index + 1} of ${chords.length}`}
                onClick={() => onFix([chord])}
                // The picture's own paper fills the tile, so pictures of different sizes still line up.
                style={pageUrl ? { backgroundColor: chord.patch?.page ?? chord.paper } : undefined}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-hairline-strong transition-colors duration-fast ease-out-quart hover:border-honey focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey"
              >
                {pageUrl ? (
                  <ChordCloseUp chord={chord} pageUrl={pageUrl} />
                ) : (
                  <span className="px-2 font-mono text-title text-fg">{chord.chord}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          className="h-11"
          disabled={!chords.every(({ chord }) => isChord(chord))}
          onClick={onConfirm}
        >
          {isMixed ? `Fix all ${chords.length}` : isOne ? `Yes, ${name}` : `Yes, all ${name}`}
        </Button>
        {canKeep ? (
          <Button type="button" variant="outline" className="h-11" onClick={onKeepPrinted}>
            {isOneName(chords.map((chord) => chord.printed))
              ? `No, keep ${printed}`
              : "They're right"}
          </Button>
        ) : null}
        {onSplit ? (
          <Button type="button" variant="ghost" className="h-11" onClick={onSplit}>
            Check each
          </Button>
        ) : (
          <Button
            type="button"
            variant={canKeep ? "ghost" : "outline"}
            className="h-11"
            onClick={() => onFix(chords)}
          >
            {canKeep ? "Pick another chord" : isOne ? "No" : "No, none of them"}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {onBack ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              aria-label="Back to the last answer"
              onClick={onBack}
            >
              Back
            </Button>
          ) : null}
          {/* With one question, closing the screen does the same. */}
          {progress ? (
            <Button type="button" variant="ghost" className="h-11" onClick={onSkip}>
              Skip
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface ChordFixProps {
  /** The chords to rename together; none when a missed chord is being added. */
  chords: ChartChord[];
  /** Other chords on this chart, the most used first. */
  suggestions: string[];
  /** The move the chart is shown with behind this screen. */
  shift?: KeyShift;
  getPageUrl: PagePicture;
  /** Called with everything typed so far, so a stray tap can't throw it away. */
  onType: (name: string) => void;
  onSave: (name: string) => void;
  onRemove?: () => void;
  onCancel: () => void;
}

/** Asks what a chord says. The chart's other chords come first, because a misread chord is nearly always one of them. */
function ChordFix({
  chords,
  suggestions,
  shift,
  getPageUrl,
  onType,
  onSave,
  onRemove,
  onCancel,
}: ChordFixProps) {
  const [name, setName] = useState("");
  const [first] = chords;
  const pageUrl = first ? getPageUrl(first) : undefined;
  const isValid = isChord(name);

  const handleSubmit = (eventArgs: FormEvent) => {
    eventArgs.preventDefault();

    if (isValid) {
      onSave(name.trim());
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex min-h-11 items-center gap-3">
        {first && pageUrl ? <ChordCloseUp chord={first} pageUrl={pageUrl} /> : null}
        <div className="min-w-0 flex-1">
          <h3 className="text-title text-fg">
            {chords.length > 1
              ? `What should these ${chords.length} chords be?`
              : "What should this chord be?"}
          </h3>
          {first ? (
            <p className="text-label text-fg-muted">
              {first.printed ? (
                <>
                  The chart says <span className="font-mono">{first.printed}</span>, but it looks
                  like it should be{" "}
                </>
              ) : (
                "It looks like "
              )}
              <span className="font-mono">{first.chord}</span>.
            </p>
          ) : null}
        </div>
      </div>
      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((suggestion) => (
            <Button
              key={suggestion}
              type="button"
              variant="outline"
              className="h-11 min-w-11 px-3 font-mono"
              onClick={() => onSave(suggestion)}
            >
              {suggestion}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          aria-label="Chord"
          value={name}
          maxLength={20}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Or type it"
          onChange={(eventArgs) => {
            setName(eventArgs.target.value);
            onType(eventArgs.target.value);
          }}
          className="h-11 w-32 font-mono text-base"
        />
        <Button type="submit" className="h-11" disabled={!isValid}>
          Save
        </Button>
        {onRemove ? (
          <Button type="button" variant="ghost" className="h-11" onClick={onRemove}>
            Not a chord
          </Button>
        ) : null}
        <Button type="button" variant="ghost" className="ml-auto h-11" onClick={onCancel}>
          Back
        </Button>
      </div>
      {name ? (
        <p className="text-label text-fg">
          {isValid
            ? describeShown([name.trim()], shift)
            : "Type a chord such as G, F#m7 or D/F#."}
        </p>
      ) : null}
    </form>
  );
}

export { ChordFix, ChordQuestion };
