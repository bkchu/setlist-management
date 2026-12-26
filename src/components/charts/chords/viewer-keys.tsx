import { FileImageIcon, Music2Icon } from "lucide-react";
import { KeyChips } from "@/components/songs/key-chips";
import { Button } from "@/components/ui/button";
import type { usePenTap } from "@/components/charts/ink/use-pen-tap";
import { cn } from "@/lib/utils";

interface ViewerKeysProps {
  viewedKey: string;
  /** The key the team plays the song in; missing where no setlist sets one. */
  teamKey?: string;
  /** Says why the chart can't be shown in another key; the keys are then not offered. */
  fixedReason?: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Gets no key to go back to the team's. */
  onPickKey: (key: string | undefined) => void;
  /** Shown only while the chart's chords are changed. */
  original?: { isShown: boolean; onToggle: () => void };
  penTap: ReturnType<typeof usePenTap>;
}

const SQUARE =
  "inline-flex w-[52px] items-center justify-center rounded-xl border bg-surface-overlay shadow-ambient-modal transition-transform duration-fast ease-out-quart active:scale-[0.96] focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey";

/** The key button at the bottom left of the chart viewer, with the panel to pick a key only this person sees. */
function ViewerKeys({
  viewedKey,
  teamKey,
  fixedReason,
  isOpen,
  onOpenChange,
  onPickKey,
  original,
  penTap,
}: ViewerKeysProps) {
  const isOwnKey = Boolean(teamKey) && teamKey !== viewedKey;

  return (
    <>
      {isOpen ? (
        <button
          type="button"
          aria-label="Close keys"
          onClick={() => onOpenChange(false)}
          className="absolute inset-0 z-60 cursor-default"
        />
      ) : null}

      {isOpen ? (
        <div
          role="group"
          aria-label="Keys"
          className="absolute bottom-[118px] left-2 z-60 flex w-[calc(100%-1rem)] max-w-md flex-col gap-3 rounded-xl border border-hairline bg-surface-overlay p-3 shadow-ambient-modal"
          {...penTap}
        >
          <p className="text-body text-fg-muted">
            {fixedReason ??
              (teamKey
                ? `Only you see this. The team stays in ${teamKey}.`
                : "Pick a key to see this chart in.")}
          </p>
          {fixedReason ? null : (
            <KeyChips
              selectedKey={viewedKey}
              onSelect={(key) => {
                onPickKey(key);
                onOpenChange(false);
              }}
              chartCounts={{}}
            />
          )}
          {isOwnKey ? (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={() => {
                onPickKey(undefined);
                onOpenChange(false);
              }}
            >
              Back to {teamKey}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="absolute bottom-3 left-2 z-60 flex flex-col gap-1.5" {...penTap}>
        {original ? (
          <button
            type="button"
            aria-label="Show the chart as uploaded"
            aria-pressed={original.isShown}
            onClick={original.onToggle}
            className={cn(
              SQUARE,
              "h-11",
              original.isShown ? "border-honey text-honey" : "border-hairline text-fg-muted",
            )}
          >
            <FileImageIcon className="h-5 w-5" strokeWidth={1.75} />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={viewedKey ? `Key ${viewedKey}` : "Key"}
          aria-expanded={isOpen}
          onClick={() => onOpenChange(!isOpen)}
          className={cn(
            SQUARE,
            "h-[52px] font-mono text-title",
            isOwnKey ? "border-honey text-honey" : "border-hairline text-fg",
          )}
        >
          {viewedKey || <Music2Icon className="h-5 w-5" strokeWidth={1.75} />}
        </button>
      </div>
    </>
  );
}

export { ViewerKeys };
