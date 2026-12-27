import { FileImageIcon, Loader2Icon, MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCapoFret, isOpenShape, isSameKey } from "@/lib/chords/chord";
import { getOtherSpelling, listPitches, stepKey } from "@/lib/chords/key-steps";
import { cn } from "@/lib/utils";

interface KeyPickerProps {
  selectedKey: string;
  onSelect: (key: string) => void;
  /** Keys the song has an uploaded chart in. */
  uploadedKeys?: string[];
  /** The keys the page may be in while nobody has said which one it is. */
  doubtfulKeys?: string[];
  /** The key the team plays in; keys a capo can turn into it then say the fret. */
  teamKey?: string;
  /** The pick is for the whole team, so nobody needs a capo for it. */
  isForTeam?: boolean;
  /** Says beside the selected key what it means here; without it the picker is only the keys. */
  detail?: string;
  /** The chart is on its way to the selected key. */
  isWaiting?: boolean;
  disabled?: boolean;
  /** Puts all keys on one row where the screen is wide enough, for the strip under a chart. */
  isWide?: boolean;
  className?: string;
}

/** Lists the keys of a song's uploaded charts. */
function listUploadedKeys(keyedFiles: Partial<Record<string, readonly unknown[]>> = {}): string[] {
  return Object.entries(keyedFiles).flatMap(([key, files]) => (files?.length ? [key] : []));
}

/** Picks a key: half a step at a time, or any of the 12 going up from C. */
function KeyPicker({
  selectedKey,
  onSelect,
  uploadedKeys = [],
  doubtfulKeys = [],
  teamKey,
  isForTeam = false,
  detail,
  isWaiting,
  disabled,
  isWide,
  className,
}: KeyPickerProps) {
  const keys = listPitches([selectedKey, teamKey, ...uploadedKeys]);
  const otherSpelling = selectedKey ? getOtherSpelling(selectedKey) : undefined;

  /** Goes half a step up or down, onto the spelling the button for that pitch shows. */
  const handleStep = (halfSteps: number) => {
    const next = stepKey(selectedKey, halfSteps);

    onSelect(keys.find((key) => isSameKey(key, next)) ?? next);
  };

  const isDoubtful = (key: string) => doubtfulKeys.some((doubtful) => isSameKey(doubtful, key));
  // Which key the original is in is just what is in doubt.
  const isUploaded = (key: string) =>
    doubtfulKeys.length === 0 && uploadedKeys.some((uploaded) => isSameKey(uploaded, key));

  /** Names what is special about a key, in the few letters that fit under it. */
  const getNote = (key: string): string | undefined => {
    if (isDoubtful(key)) {
      return "Chart?";
    }

    if (teamKey && isSameKey(key, teamKey)) {
      return "Team";
    }

    const fret = teamKey && !isForTeam ? getCapoFret(teamKey, key) : undefined;

    if (fret) {
      return `Capo ${fret}`;
    }

    return isUploaded(key) ? "Original" : undefined;
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      {detail !== undefined ? (
        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-11 w-11 shrink-0"
            disabled={disabled || !selectedKey}
            aria-label="Down half a step"
            onClick={() => handleStep(-1)}
          >
            <MinusIcon className="h-4 w-4" strokeWidth={1.75} />
          </Button>
          <span className="w-11 shrink-0 text-center font-mono text-headline text-fg">
            {selectedKey || (
              <span aria-hidden className="text-fg-muted">
                {doubtfulKeys.length > 0 ? "?" : "–"}
              </span>
            )}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-11 w-11 shrink-0"
            disabled={disabled || !selectedKey}
            aria-label="Up half a step"
            onClick={() => handleStep(1)}
          >
            <PlusIcon className="h-4 w-4" strokeWidth={1.75} />
          </Button>
          <p
            // The seconds of a wait would interrupt a screen reader every time they change.
            role={isWaiting ? undefined : "status"}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 pl-2 text-body leading-snug text-fg-muted"
          >
            {isWaiting ? (
              <Loader2Icon
                className="h-3.5 w-3.5 shrink-0 animate-spin text-honey motion-reduce:animate-none"
                strokeWidth={1.75}
              />
            ) : null}
            {detail}
          </p>
          {otherSpelling ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0"
              disabled={disabled}
              onClick={() => onSelect(otherSpelling)}
            >
              Call it {otherSpelling}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div
        role="group"
        aria-label="Keys"
        className={cn("grid grid-cols-6 gap-1 sm:gap-1.5", isWide && "md:grid-cols-12")}
      >
        {keys.map((key) => {
          const note = getNote(key);
          const isSelected = selectedKey === key;

          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={[key, note?.toLowerCase(), isUploaded(key) && note !== "Original" ? "original" : ""]
                .filter(Boolean)
                .join(", ")}
              onClick={() => onSelect(key)}
              className={cn(
                "flex h-[52px] min-w-0 flex-col items-center justify-center rounded-md border",
                "transition-colors duration-fast ease-out-quart motion-reduce:transition-none",
                "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base",
                "disabled:pointer-events-none disabled:opacity-40",
                isSelected
                  ? "border-honey bg-honey-soft text-honey"
                  : "border-hairline text-fg hover:border-hairline-strong hover:bg-surface-elevated active:bg-surface-elevated",
              )}
            >
              <span className="flex items-center gap-1 font-mono text-title leading-tight">
                {key}
                {isUploaded(key) ? (
                  <FileImageIcon
                    aria-hidden
                    className="h-3 w-3 shrink-0"
                    strokeWidth={1.75}
                  />
                ) : null}
              </span>
              {note ? (
                <span
                  className={cn(
                    "text-label leading-tight tracking-normal",
                    note !== "Original" && isWide && "md:text-body md:leading-tight",
                    isSelected
                      ? "text-honey"
                      : // Of all the capo positions these are the ones a guitarist looks for.
                        note.startsWith("Capo") && isOpenShape(key)
                        ? "text-fg"
                        : "text-fg-muted",
                  )}
                >
                  {note}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export { KeyPicker, listUploadedKeys };
