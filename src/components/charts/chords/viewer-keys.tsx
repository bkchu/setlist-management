import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDownIcon, FileImageIcon, Music2Icon, PencilIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { KeyDetail, KeyGrid } from "@/components/songs/key-picker";
import { Button } from "@/components/ui/button";
import type { usePenTap } from "@/components/charts/ink/use-pen-tap";
import { describePreview } from "@/lib/chords/chart-notice";
import { getCapoFret, isSameKey } from "@/lib/chords/chord";
import { listPitches } from "@/lib/chords/key-steps";
import { cn } from "@/lib/utils";
import { CapoPicker } from "./capo-picker";

interface ViewerKeysProps {
  /** The key that is really on screen; empty when nobody has said. */
  keyOnScreen: string;
  /** The key this person asked for, or else the team's. */
  askedKey: string;
  /** The key the team plays the song in; missing where no setlist sets one. */
  teamKey?: string;
  /** The key the chart was uploaded in. */
  originalKey?: string;
  /** The chart is on its way from the key on screen to the asked one. */
  isChanging: boolean;
  /** Says what the picked key is waiting for, in place of what it means. */
  waitText?: string;
  /** Says why the chart can't be shown in another key; the keys are then not offered. */
  fixedReason?: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Gets no key to go back to the team's. */
  onPickKey: (key: string | undefined) => void;
  /** Opens where the team's key is changed; missing where no setlist sets one. */
  onEditTeamKey?: () => void;
  /** Missing while nothing is drawn over the page. */
  original?: { isShown: boolean; onShow: () => void };
  /** Missing while the chart has no chords to work on. */
  chords?: { label: string; hasUnsure: boolean; onOpen: () => void };
  /** What the chart has to say; the panel covers the bar that says it otherwise. */
  notice?: ReactNode;
  /** The chart has something to ask, and the bar that asks it is put away. */
  isNoticeResting?: boolean;
  /** Called with how much room the key takes along the bottom, which its capo and the key's own letters change. */
  onTileWidthChange?: (width: number) => void;
  penTap: ReturnType<typeof usePenTap>;
}

const TILE =
  "inline-flex min-w-[68px] items-center justify-center rounded-xl border bg-surface-overlay shadow-ambient-modal transition-transform duration-fast ease-out-quart active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-background";

type PickInput = Pick<ViewerKeysProps, "askedKey" | "teamKey" | "keyOnScreen">;
type MoreItemProps = {
  icon: LucideIcon;
  label: string;
  /** Says whose chart it touches. */
  scope: string;
  onClick: () => void;
};

/** Says what to do with a picked capo, or that the page is not in the asked key; nothing while the page shows what the team plays. */
function describePick({ askedKey, teamKey, keyOnScreen }: PickInput): string | undefined {
  if (keyOnScreen && !isSameKey(keyOnScreen, askedKey)) {
    return `The chart is still in ${keyOnScreen}.`;
  }

  const fret = teamKey ? getCapoFret(teamKey, askedKey) : undefined;

  return fret
    ? `Put the capo on fret ${fret} and play what you see. It sounds in ${teamKey}.`
    : undefined;
}

/** Says how the chords on the page differ from the team's key, or nothing when they don't. */
function getPageNote({
  askedKey,
  teamKey,
  keyOnScreen,
}: PickInput): { title: string; detail?: string } | undefined {
  if (!teamKey || !keyOnScreen || isSameKey(keyOnScreen, teamKey)) {
    return undefined;
  }

  const fret = isSameKey(keyOnScreen, askedKey) ? getCapoFret(teamKey, keyOnScreen) : undefined;

  return fret
    ? { title: `Capo ${fret}`, detail: `${keyOnScreen} shapes` }
    : { title: `Chart in ${keyOnScreen}` };
}

/** One line of the "More" list. */
function MoreItem({ icon: Icon, label, scope, onClick }: MoreItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-body text-fg transition-colors duration-fast ease-out-quart hover:bg-surface-elevated focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-honey"
    >
      <Icon className="h-4 w-4 shrink-0 text-fg-muted" strokeWidth={1.75} />
      {label}
      <span className="ml-auto text-label text-fg-muted">{scope}</span>
    </button>
  );
}

/** The key at the bottom left of the chart viewer, and the panel behind it: the team's key, then this person's capo. */
function ViewerKeys({
  keyOnScreen,
  askedKey,
  teamKey,
  originalKey,
  isChanging,
  waitText,
  fixedReason,
  isOpen,
  onOpenChange,
  onPickKey,
  onEditTeamKey,
  original,
  chords,
  notice,
  isNoticeResting,
  onTileWidthChange,
  penTap,
}: ViewerKeysProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const usesKeyboardRef = useRef(false);
  // Safari rings a button that gets the focus from a script, even after a tap.
  const [isFocusQuiet, setIsFocusQuiet] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const pageNote = getPageNote({ askedKey, teamKey, keyOnScreen });
  const hasOwnCapo =
    Boolean(teamKey) && keyOnScreen === askedKey && !isSameKey(askedKey, teamKey ?? "");
  // A key that could not be shown must not look picked while the page is in another.
  const isStuck =
    !isChanging &&
    !original?.isShown &&
    Boolean(keyOnScreen) &&
    !isSameKey(keyOnScreen, askedKey);
  const litKey = isStuck ? keyOnScreen : askedKey;
  // The large letter is always the team's key, whatever chords this person reads.
  const songKey = teamKey ?? keyOnScreen;
  const isAway = !teamKey && Boolean(originalKey) && !isSameKey(litKey, originalKey ?? "");
  // With one key possible there is nothing to pick.
  const canPick = !fixedReason;
  // Once it shows, the notice has the way back.
  const canShowOriginal = Boolean(original) && !original?.isShown;
  const hasMore = canShowOriginal || Boolean(chords);
  const meaning =
    waitText ??
    describePick({
      askedKey,
      teamKey,
      // Looking at the original is a choice, not a change that failed.
      keyOnScreen: original?.isShown ? askedKey : keyOnScreen,
    });

  // The panel takes the button's place, so the keyboard would otherwise be left on nothing.
  useEffect(() => {
    if (isOpen) {
      // Every visit starts with the one thing most people came for.
      setIsMoreOpen(false);
      panelRef.current?.focus({ preventScroll: true });
    } else if (wasOpenRef.current) {
      setIsFocusQuiet(!usesKeyboardRef.current);
      tileRef.current?.focus({ preventScroll: true });
    }

    wasOpenRef.current = isOpen;
  }, [isOpen]);

  useLayoutEffect(() => {
    const tile = tileRef.current;

    if (isOpen || !tile || !onTileWidthChange || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const observer = new ResizeObserver(() => onTileWidthChange(tile.offsetWidth));

    observer.observe(tile, { box: "border-box" });

    return () => observer.disconnect();
  }, [isOpen, onTileWidthChange]);

  if (isOpen) {
    return (
      <>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close keys"
          onClick={() => onOpenChange(false)}
          className="absolute inset-0 z-60 cursor-default"
        />
        <div
          ref={panelRef}
          data-key-panel
          onKeyDown={() => {
            usesKeyboardRef.current = true;
          }}
          role="group"
          aria-label={teamKey ? "Key and capo" : "Key"}
          tabIndex={-1}
          className="absolute inset-x-2 bottom-3 z-60 flex flex-col gap-3 rounded-xl border border-hairline bg-surface-overlay p-3 shadow-ambient-modal outline-hidden animate-in fade-in-0 slide-in-from-bottom-2 duration-fast ease-out-quart motion-reduce:animate-none min-[560px]:right-auto min-[560px]:w-[460px]"
          {...penTap}
        >
          {teamKey ? (
            <div className="flex items-center gap-3">
              <span className="min-w-9 text-center font-mono text-3xl font-semibold leading-none text-fg">
                {teamKey}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body leading-snug text-fg">Team's key</p>
                <p className="text-label text-fg-muted">The same for everyone</p>
              </div>
              {onEditTeamKey ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 shrink-0"
                  aria-label="Change key for everyone"
                  onClick={onEditTeamKey}
                >
                  Change key
                </Button>
              ) : null}
            </div>
          ) : null}
          {notice}
          {canPick || notice ? null : <p className="text-body text-fg">{fixedReason}</p>}
          {canPick && teamKey ? (
            <CapoPicker teamKey={teamKey} shownKey={isStuck ? "" : askedKey} onPick={onPickKey}>
              {meaning ? <KeyDetail isWaiting={Boolean(waitText)}>{meaning}</KeyDetail> : null}
            </CapoPicker>
          ) : null}
          {canPick && !teamKey ? (
            <>
              <KeyDetail isWaiting={Boolean(waitText)}>
                {meaning ??
                  (isAway
                    ? describePreview(originalKey ?? "", litKey)
                    : litKey
                      ? `Written in ${litKey}. Tap a key to see it in that one.`
                      : "Tap a key to see the chart in it.")}
              </KeyDetail>
              <KeyGrid
                selectedKey={litKey}
                onSelect={onPickKey}
                keys={listPitches([litKey, originalKey])}
              />
            </>
          ) : null}
          {isMoreOpen ? (
            <div className="flex flex-col border-t border-hairline pt-1">
              {canShowOriginal ? (
                <MoreItem
                  icon={FileImageIcon}
                  label="Show the original chart"
                  scope="Only you"
                  onClick={() => {
                    original?.onShow();
                    onOpenChange(false);
                  }}
                />
              ) : null}
              {chords ? (
                <MoreItem
                  icon={PencilIcon}
                  label={chords.label}
                  scope="Everyone"
                  onClick={chords.onOpen}
                />
              ) : null}
            </div>
          ) : null}
          <div className="flex items-center gap-1">
            {isAway && canPick ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 px-3"
                onClick={() => onPickKey(originalKey)}
              >
                Back to {originalKey}
              </Button>
            ) : null}
            {hasMore ? (
              <Button
                type="button"
                variant="ghost"
                aria-expanded={isMoreOpen}
                className={cn(
                  "relative h-11 gap-1.5 px-3",
                  isMoreOpen && "bg-surface-elevated text-fg",
                )}
                onClick={() => setIsMoreOpen((isShown) => !isShown)}
              >
                More
                {chords?.hasUnsure ? (
                  <span
                    aria-hidden
                    className="absolute right-1 top-2 h-1.5 w-1.5 rounded-full bg-coral"
                  />
                ) : null}
                <ChevronDownIcon
                  className={cn(
                    "h-3.5 w-3.5 text-fg-muted transition-transform duration-fast ease-out-quart motion-reduce:transition-none",
                    isMoreOpen && "rotate-180",
                  )}
                  strokeWidth={1.75}
                />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="ml-auto h-11"
              onClick={() => onOpenChange(false)}
            >
              Done
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="absolute bottom-3 left-2 z-60" {...penTap}>
      <button
        ref={tileRef}
        type="button"
        aria-label={[
          songKey ? `${teamKey ? "Team's key" : "Key"} ${songKey}` : "Key",
          isChanging && !teamKey ? `changing to ${askedKey}` : "",
          pageNote?.title.replace(/^[A-Z]/, (letter) => letter.toLowerCase()),
          pageNote?.detail,
          isNoticeResting ? "has a message" : "",
        ]
          .filter(Boolean)
          .join(", ")}
        aria-expanded={false}
        onBlur={() => setIsFocusQuiet(false)}
        onClick={({ detail }) => {
          // A click made with a key counts no presses.
          usesKeyboardRef.current = detail === 0;
          onOpenChange(true);
        }}
        className={cn(
          TILE,
          isFocusQuiet && "focus-visible:ring-0 focus-visible:ring-offset-0",
          "relative min-h-[56px] gap-3 px-3 py-1.5",
          hasOwnCapo ? "border-honey" : "border-hairline",
        )}
      >
        {isNoticeResting ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-coral animate-in fade-in-0 duration-fast motion-reduce:animate-none"
          />
        ) : null}
        <span className="flex min-w-9 flex-col items-center gap-0.5 text-fg">
          {isChanging && !teamKey && keyOnScreen ? (
            <span className="font-mono text-title leading-tight">
              {keyOnScreen}→{askedKey}
            </span>
          ) : (
            <span className="font-mono text-3xl font-semibold leading-none tracking-normal">
              {songKey || <Music2Icon className="h-5 w-5" strokeWidth={1.75} />}
            </span>
          )}
          <span className="whitespace-nowrap text-label leading-tight tracking-normal text-fg-muted">
            {teamKey ? "Team's key" : "Key"}
          </span>
        </span>
        {pageNote ? (
          <span
            className={cn(
              "flex flex-col items-start gap-0.5 whitespace-nowrap border-l border-hairline pl-3 text-left tracking-normal",
              hasOwnCapo ? "text-honey" : "text-fg",
            )}
          >
            <span className="text-title font-medium leading-tight">{pageNote.title}</span>
            {pageNote.detail ? (
              <span className="text-label leading-tight">{pageNote.detail}</span>
            ) : null}
          </span>
        ) : null}
      </button>
    </div>
  );
}

export { ViewerKeys };
