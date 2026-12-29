import { useState } from "react";
import { ChevronDownIcon, FileImageIcon, Loader2Icon, MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isSameKey } from "@/lib/chords/chord";
import { getOtherSpelling, listPitches, stepKey } from "@/lib/chords/key-steps";
import { cn } from "@/lib/utils";

interface KeyStepperProps {
  selectedKey: string;
  onSelect: (key: string) => void;
  /** The 12 keys, spelled the way this song spells them. */
  keys: string[];
  /** Says beside the selected key what it means here. */
  detail: string;
  /** The chart is on its way to the selected key. */
  isWaiting?: boolean;
  disabled?: boolean;
  /** The keys the page may be in while nobody has said which one it is. */
  isInDoubt?: boolean;
  /** Makes the key itself open and close the list of all keys; missing where that list is always there. */
  list?: { isOpen: boolean; onToggle: () => void };
}

interface KeyGridProps {
  selectedKey: string;
  onSelect: (key: string) => void;
  keys: string[];
  /** Keys the song has an uploaded chart in. */
  uploadedKeys?: string[];
  doubtfulKeys?: string[];
  /** The key the team plays in. */
  teamKey?: string;
  disabled?: boolean;
}

interface KeyPickerProps extends Omit<KeyGridProps, "keys"> {
  /** Says beside the selected key what it means here; without it the picker is only the keys. */
  detail?: string;
  isWaiting?: boolean;
  /** Keeps the 12 keys away until the selected one is tapped, for a screen where picking a key is not the main thing. */
  isCollapsible?: boolean;
  /** The key to offer a way back to. */
  homeKey?: string;
  className?: string;
}

/** Lists the keys of a song's uploaded charts. */
function listUploadedKeys(keyedFiles: Partial<Record<string, readonly unknown[]>> = {}): string[] {
  return Object.entries(keyedFiles).flatMap(([key, files]) => (files?.length ? [key] : []));
}

/** Shows the selected key with a half step down and up beside it. */
function KeyStepper({
  selectedKey,
  onSelect,
  keys,
  detail,
  isWaiting,
  disabled,
  isInDoubt,
  list,
}: KeyStepperProps) {
  const isListed = !list || list.isOpen;
  const otherSpelling = selectedKey && isListed ? getOtherSpelling(selectedKey) : undefined;
  const label = selectedKey || (
    <span aria-hidden className="text-fg-muted">
      {isInDoubt ? "?" : "–"}
    </span>
  );

  /** Goes half a step up or down, onto the spelling the button for that pitch shows. */
  const handleStep = (halfSteps: number) => {
    const next = stepKey(selectedKey, halfSteps);

    onSelect(keys.find((key) => isSameKey(key, next)) ?? next);
  };

  return (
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
      {list ? (
        <button
          type="button"
          aria-label={selectedKey ? `${selectedKey}, all keys` : "All keys"}
          aria-expanded={list.isOpen}
          onClick={list.onToggle}
          className="flex h-11 min-w-16 shrink-0 items-center justify-center gap-1 rounded-md border border-hairline px-2 font-mono text-headline text-fg transition-colors duration-fast ease-out-quart hover:bg-surface-elevated focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey"
        >
          {label}
          <ChevronDownIcon
            className={cn(
              "h-3.5 w-3.5 text-fg-muted transition-transform duration-fast ease-out-quart motion-reduce:transition-none",
              list.isOpen && "rotate-180",
            )}
            strokeWidth={1.75}
          />
        </button>
      ) : (
        <span className="w-11 shrink-0 text-center font-mono text-headline text-fg">{label}</span>
      )}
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
  );
}

/** Shows all 12 keys, going up from C. */
function KeyGrid({
  selectedKey,
  onSelect,
  keys,
  uploadedKeys = [],
  doubtfulKeys = [],
  teamKey,
  disabled,
}: KeyGridProps) {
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

    return isUploaded(key) ? "Original" : undefined;
  };

  return (
    <div role="group" aria-label="Keys" className="grid grid-cols-6 gap-1 sm:gap-1.5">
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
                  isSelected ? "text-honey" : "text-fg-muted",
                )}
              >
                {note}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Picks a key: half a step at a time, or any of the 12. */
function KeyPicker({
  selectedKey,
  onSelect,
  uploadedKeys = [],
  doubtfulKeys = [],
  teamKey,
  detail,
  isWaiting,
  isCollapsible = false,
  homeKey,
  disabled,
  className,
}: KeyPickerProps) {
  const [isListOpen, setIsListOpen] = useState(false);
  const keys = listPitches([selectedKey, teamKey, ...uploadedKeys]);
  // Without a key there is nothing to step from, so the list is the only way to pick one.
  const canCollapse = isCollapsible && Boolean(selectedKey);
  const isAway = Boolean(homeKey && selectedKey) && !isSameKey(homeKey ?? "", selectedKey);

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      {detail !== undefined ? (
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          <div className="min-w-[min(100%,20rem)] flex-1">
            <KeyStepper
              selectedKey={selectedKey}
              onSelect={onSelect}
              keys={keys}
              detail={detail}
              isWaiting={isWaiting}
              disabled={disabled}
              isInDoubt={doubtfulKeys.length > 0}
              list={
                canCollapse
                  ? { isOpen: isListOpen, onToggle: () => setIsListOpen(!isListOpen) }
                  : undefined
              }
            />
          </div>
          {isAway && homeKey ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => onSelect(homeKey)}
            >
              Back to {homeKey}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canCollapse && !isListOpen ? null : (
        <KeyGrid
          selectedKey={selectedKey}
          onSelect={onSelect}
          keys={keys}
          uploadedKeys={uploadedKeys}
          doubtfulKeys={doubtfulKeys}
          teamKey={teamKey}
          disabled={disabled}
        />
      )}
    </div>
  );
}

export { KeyGrid, KeyPicker, KeyStepper, listUploadedKeys };
