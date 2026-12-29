import { useState } from "react";
import type { ReactNode } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isSameKey } from "@/lib/chords/chord";
import { getOtherSpelling, listPitches } from "@/lib/chords/key-steps";
import { cn } from "@/lib/utils";

interface KeyGridProps {
  selectedKey: string;
  onSelect: (key: string) => void;
  /** The 12 keys, spelled the way this song spells them. */
  keys: string[];
  /** The key it is now, while a new one is picked. */
  currentKey?: string;
  /** The key the chart is written in, where picking one only shows it another way. */
  homeKey?: string;
  disabled?: boolean;
}

interface KeyPickerProps extends Omit<KeyGridProps, "keys" | "homeKey"> {
  /** The keys of the song's charts, which settle whether a key is called F# or Gb. */
  uploadedKeys?: string[];
  /** Says under the keys what the selected one means here; without it the picker is only the keys. */
  detail?: string;
  /** The chart is on its way to the selected key. */
  isWaiting?: boolean;
}

interface KeyDetailProps {
  children: ReactNode;
  isWaiting?: boolean;
  className?: string;
}

interface KeyTryoutProps {
  /** The key on screen; empty when nobody knows it yet. */
  selectedKey: string;
  /** The key the chart is written in. */
  homeKey?: string;
  onSelect: (key: string) => void;
  uploadedKeys?: string[];
  /** Says which key is on screen, or what it is waiting for; left out while the chart is as it was uploaded. */
  detail?: string;
  isWaiting?: boolean;
}

/** Lists the keys of a song's uploaded charts. */
function listUploadedKeys(keyedFiles: Partial<Record<string, readonly unknown[]>> = {}): string[] {
  return Object.entries(keyedFiles).flatMap(([key, files]) => (files?.length ? [key] : []));
}

/** Shows all 12 keys, going up from C. */
function KeyGrid({
  selectedKey,
  onSelect,
  keys,
  currentKey,
  homeKey,
  disabled,
}: KeyGridProps) {
  const marks = [
    { key: currentKey, mark: "Now", description: "the key now" },
    { key: homeKey, mark: "Original", description: "the original key" },
  ];

  return (
    <div role="group" aria-label="Keys" className="grid grid-cols-6 gap-1 sm:gap-1.5">
      {keys.map((key) => {
        const marked = marks.find((candidate) => candidate.key && isSameKey(key, candidate.key));
        const isSelected = selectedKey === key;

        return (
          <button
            key={key}
            type="button"
            disabled={disabled}
            aria-pressed={isSelected}
            aria-label={marked ? `${key}, ${marked.description}` : key}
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
            <span className="font-mono text-title leading-tight">{key}</span>
            {marked ? (
              <span
                className={cn(
                  "text-label leading-tight tracking-normal",
                  isSelected ? "text-honey" : "text-fg-muted",
                )}
              >
                {marked.mark}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Says what the picked key means, with a spinner while the chart is on its way to it. */
function KeyDetail({ children, isWaiting, className }: KeyDetailProps) {
  return (
    <p
      // The seconds of a wait would interrupt a screen reader every time they change.
      role={isWaiting ? undefined : "status"}
      className={cn("flex min-w-0 items-center gap-2 text-body leading-snug text-fg", className)}
    >
      {isWaiting ? (
        <Loader2Icon
          className="h-3.5 w-3.5 shrink-0 animate-spin text-honey motion-reduce:animate-none"
          strokeWidth={1.75}
        />
      ) : null}
      <span className="min-w-0 flex-1 whitespace-pre-line text-pretty">{children}</span>
    </p>
  );
}

/** Picks one of the 12 keys. */
function KeyPicker({
  selectedKey,
  onSelect,
  uploadedKeys = [],
  currentKey,
  detail,
  isWaiting,
  disabled,
}: KeyPickerProps) {
  const otherSpelling = selectedKey ? getOtherSpelling(selectedKey) : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <KeyGrid
        selectedKey={selectedKey}
        onSelect={onSelect}
        keys={listPitches([selectedKey, currentKey, ...uploadedKeys])}
        currentKey={currentKey}
        disabled={disabled}
      />
      {detail !== undefined || otherSpelling ? (
        // Keeps room for what a pick says, which takes two lines on a phone, so a pick moves nothing.
        <div className="flex min-h-10 items-start justify-between gap-3 sm:min-h-6">
          <KeyDetail isWaiting={isWaiting} className="flex-1">
            {detail}
          </KeyDetail>
          {otherSpelling ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-my-1.5 shrink-0"
              disabled={disabled}
              onClick={() => onSelect(otherSpelling)}
            >
              Call it {otherSpelling}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Lets someone look at a chart in another key on a screen where that is not the main thing, so the keys stay away until asked for. */
function KeyTryout({
  selectedKey,
  homeKey,
  onSelect,
  uploadedKeys = [],
  detail,
  isWaiting,
}: KeyTryoutProps) {
  const [isTrying, setIsTrying] = useState(false);
  const isAway = Boolean(homeKey && selectedKey) && !isSameKey(homeKey ?? "", selectedKey);
  // Without a key there is nothing to go back to, and once the wait is over picking one is all there is to do.
  const isOpen = isTrying || isAway || (!selectedKey && !isWaiting);

  return (
    <div className="flex min-w-0 flex-col gap-2 py-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        {detail ? (
          <KeyDetail isWaiting={isWaiting} className="flex-1">
            {detail}
          </KeyDetail>
        ) : null}
        {/* Away from its own key, the way back is that key in the grid. */}
        {selectedKey && !isAway ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0"
            onClick={() => setIsTrying(!isOpen)}
          >
            {isOpen ? "Close" : "Preview another key"}
          </Button>
        ) : null}
        {selectedKey && !detail ? (
          <p className="flex-1 text-label text-fg-muted">Only you will see it.</p>
        ) : null}
      </div>
      {isOpen ? (
        <KeyGrid
          selectedKey={selectedKey}
          onSelect={onSelect}
          homeKey={homeKey}
          keys={listPitches([selectedKey, homeKey, ...uploadedKeys])}
        />
      ) : null}
    </div>
  );
}

export { KeyDetail, KeyGrid, KeyPicker, KeyTryout, listUploadedKeys };
