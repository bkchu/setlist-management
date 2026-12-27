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

const listNames = new Intl.ListFormat("en", { type: "conjunction" });

/** Says what chords turn into in the key the chart is shown in, which is the one the person came from. */
function describeShown(names: string[], shift: KeyShift | undefined): string {
  if (!shift || names.length === 0 || !names.every(isChord)) {
    return "";
  }

  const shown = [...new Set(names.map((name) => transposeChord(name, shift)))];

  return `In ${shift.to} ${names.length === 1 ? "it shows" : "they show"} as ${listNames.format(shown)}.`;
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
    ? `Change ${isOne ? "" : `these ${chords.length} from `}${printed} to ${name}?`
    : `Change these ${chords.length} chords?`;
}

/** Explains why the app doubts chords, so the answer needs no guessing. */
function describeDoubt(
  chords: ChartChord[],
  pageKey: string | null | undefined,
  shift: KeyShift | undefined,
): string {
  const [{ chord: name, printed }] = chords;
  const keyName = pageKey ? `in ${pageKey}` : "in another key";

  if (printed) {
    return [
      `The rest of the page is ${keyName}, but ${
        chords.length === 1 ? "this one was" : "these were"
      } left as printed.`,
      describeShown(
        chords.map(({ chord }) => chord),
        shift,
      ),
    ]
      .filter(Boolean)
      .join(" ");
  }

  return [
    pageKey && `The page is in ${pageKey}.`,
    describeShown(
      chords.map(() => name),
      shift,
    ),
    chords.length === 1 ? "" : "If one is different, tap it.",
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
  const [{ chord: name, printed }] = chords;
  const isOne = chords.length === 1;
  const isMixed = chords.some(({ chord }) => chord !== name);
  const canKeep = chords.every((chord) => chord.printed && isChord(chord.printed));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-title text-fg">{describeQuestion(chords)}</h3>
        {progress ? <p className="shrink-0 text-label text-fg-muted">{progress}</p> : null}
      </div>
      <p className="text-body text-fg-muted">{describeDoubt(chords, pageKey, shift)}</p>
      <div className="grid max-h-[30dvh] grid-cols-2 gap-2 overflow-y-auto sm:flex sm:flex-wrap">
        {chords.map((chord, index) => {
          const pageUrl = getPageUrl(chord);

          return (
            <button
              key={chord.id}
              type="button"
              aria-label={`Fix ${chord.chord}, ${index + 1} of ${chords.length}`}
              onClick={() => onFix([chord])}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline-strong p-1 transition-colors duration-fast ease-out-quart hover:border-honey focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey"
            >
              {pageUrl ? (
                <ChordCloseUp chord={chord} pageUrl={pageUrl} isBesideName={isMixed} />
              ) : null}
              {isMixed || !pageUrl ? (
                <span className="pr-2 font-mono text-title text-fg">
                  {pageUrl ? "→ " : ""}
                  {chord.chord}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          className="h-11"
          disabled={!chords.every(({ chord }) => isChord(chord))}
          onClick={onConfirm}
        >
          {isMixed ? `Yes, all ${chords.length}` : isOne ? `Yes, ${name}` : `Yes, all ${name}`}
        </Button>
        {canKeep ? (
          <Button type="button" variant="outline" className="h-11" onClick={onKeepPrinted}>
            {isOneName(chords.map((chord) => chord.printed))
              ? `No, keep ${printed}`
              : "No, keep as printed"}
          </Button>
        ) : null}
        {onSplit ? (
          <Button type="button" variant="ghost" className="h-11" onClick={onSplit}>
            One by one
          </Button>
        ) : (
          <Button
            type="button"
            variant={canKeep ? "ghost" : "outline"}
            className="h-11"
            onClick={() => onFix(chords)}
          >
            {canKeep ? "Another chord" : isOne ? "No" : "No, none of them"}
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
          <Button type="button" variant="ghost" className="h-11" onClick={onSkip}>
            Skip
          </Button>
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
            {chords.length > 1 ? `What should these ${chords.length} be?` : "What should it be?"}
          </h3>
          {first ? (
            <p className="text-label text-fg-muted">
              {first.printed ? (
                <>
                  The page says <span className="font-mono">{first.printed}</span>. The app thinks
                  it's{" "}
                </>
              ) : (
                "The app reads "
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
            : "Write a chord such as G, F#m7 or D/F#."}
        </p>
      ) : null}
    </form>
  );
}

export { ChordFix, ChordQuestion };
