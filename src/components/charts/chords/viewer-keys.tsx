import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { FileImageIcon, Music2Icon } from "lucide-react";
import { KeyPicker } from "@/components/songs/key-picker";
import { Button } from "@/components/ui/button";
import type { usePenTap } from "@/components/charts/ink/use-pen-tap";
import { countFrets, getCapoFret, isSameKey } from "@/lib/chords/chord";
import { describePreview } from "@/lib/chords/key-steps";
import { cn } from "@/lib/utils";
import { isOffTeamKey } from "./viewer-notice";

interface ViewerKeysProps {
  /** The key that is really on screen; empty when nobody has said. */
  keyOnScreen: string;
  /** The keys the page may be in while nobody has said which one it is; none once that is settled. */
  doubtfulKeys: string[];
  /** The key this person asked for, or else the team's. */
  askedKey: string;
  /** The key the team plays the song in; missing where no setlist sets one. */
  teamKey?: string;
  /** The key the chart was uploaded in. */
  originalKey?: string;
  uploadedKeys: string[];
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
  /** Opens where the team's key is changed, with the key that is lit here unless the page's own is in doubt; missing where no setlist sets one. */
  onEditTeamKey?: (litKey: string | undefined) => void;
  /** Missing while nothing is drawn over the page. */
  original?: { isShown: boolean; onToggle: () => void };
  /** Missing while the chart has no chords to work on. */
  chords?: { label: string; onOpen: () => void };
  /** What the chart has to say; the panel covers the bar that says it otherwise. */
  notice?: ReactNode;
  /** The chart has something to say, and the bar that says it is put away. */
  isNoticeResting?: boolean;
  penTap: ReturnType<typeof usePenTap>;
}

const TILE =
  "inline-flex min-w-[68px] flex-col items-center justify-center rounded-xl border bg-surface-overlay shadow-ambient-modal transition-transform duration-fast ease-out-quart active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-background";

type PickInput = Pick<
  ViewerKeysProps,
  "askedKey" | "teamKey" | "originalKey" | "keyOnScreen" | "doubtfulKeys"
>;

/** Says what the picked key means next to the team's, or that the page is not in it. */
function describePick({
  askedKey,
  teamKey,
  originalKey,
  keyOnScreen,
  doubtfulKeys,
}: PickInput): string {
  if (doubtfulKeys.length > 0) {
    return "First, set the key this chart is written in.";
  }

  if (keyOnScreen && !isSameKey(keyOnScreen, askedKey)) {
    return `The chart is still in ${keyOnScreen}.`;
  }

  if (!teamKey) {
    return describePreview(originalKey, askedKey);
  }

  if (isSameKey(askedKey, teamKey)) {
    return "The team's key. Only you see what you pick here.";
  }

  const fret = getCapoFret(teamKey, askedKey);

  if (!fret) {
    return `${teamKey} would need capo ${countFrets(teamKey, askedKey)}, too high to play. Only you see this.`;
  }

  return originalKey && isSameKey(originalKey, askedKey)
    ? `The original chart. Capo ${fret} to match the team in ${teamKey}. Only you see this.`
    : `Capo ${fret} to match the team in ${teamKey}. Only you see this.`;
}

/** The key at the bottom left of the chart viewer, and the panel to pick one only this person sees. */
function ViewerKeys({
  keyOnScreen,
  doubtfulKeys,
  askedKey,
  teamKey,
  originalKey,
  uploadedKeys,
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
  penTap,
}: ViewerKeysProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const usesKeyboardRef = useRef(false);
  // Safari rings a button that gets the focus from a script, even after a tap.
  const [isFocusQuiet, setIsFocusQuiet] = useState(false);
  const isOwnKey = Boolean(teamKey) && !isSameKey(askedKey, teamKey ?? "");
  const isInDoubt = doubtfulKeys.length > 0;
  const isOwnKeyOnScreen = isOwnKey && !isInDoubt && keyOnScreen === askedKey;
  const isOffTeam = isOffTeamKey(keyOnScreen, teamKey, doubtfulKeys);
  const isOnTeamKey = Boolean(teamKey && keyOnScreen) && !isOffTeam && !isChanging;
  const fret =
    isOffTeam && !isInDoubt && teamKey && keyOnScreen
      ? getCapoFret(teamKey, keyOnScreen)
      : undefined;
  // A key that could not be shown must not look picked while the page is in another.
  const isStuck =
    !isChanging &&
    !isInDoubt &&
    !original?.isShown &&
    Boolean(keyOnScreen) &&
    !isSameKey(keyOnScreen, askedKey);
  const litKey = isStuck ? keyOnScreen : askedKey;
  const hasPanelButtons = Boolean(chords || onEditTeamKey);
  const doneButton = (
    <Button
      type="button"
      variant="outline"
      className="ml-auto h-11"
      onClick={() => onOpenChange(false)}
    >
      Done
    </Button>
  );

  // The panel takes the button's place, so the keyboard would otherwise be left on nothing.
  useEffect(() => {
    if (isOpen) {
      panelRef.current?.focus({ preventScroll: true });
    } else if (wasOpenRef.current) {
      setIsFocusQuiet(!usesKeyboardRef.current);
      tileRef.current?.focus({ preventScroll: true });
    }

    wasOpenRef.current = isOpen;
  }, [isOpen]);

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
          aria-label="Change key"
          tabIndex={-1}
          className="absolute inset-x-2 bottom-3 z-60 mx-auto flex max-w-3xl flex-col gap-2.5 rounded-xl border border-hairline bg-surface-overlay p-3 shadow-ambient-modal outline-hidden animate-in fade-in-0 slide-in-from-bottom-2 duration-fast ease-out-quart motion-reduce:animate-none"
          {...penTap}
        >
          {fixedReason ? (
            <div className="flex min-h-11 items-center gap-3">
              {/* The notice gives the same reason when it has one. */}
              <div className="min-w-0 flex-1">
                {notice ?? <p className="text-body text-fg">{fixedReason}</p>}
              </div>
              {hasPanelButtons ? null : doneButton}
            </div>
          ) : (
            notice
          )}
          {fixedReason ? null : (
            <KeyPicker
              isWide
              selectedKey={litKey}
              teamKey={teamKey}
              uploadedKeys={uploadedKeys}
              doubtfulKeys={doubtfulKeys}
              isWaiting={Boolean(waitText)}
              detail={
                waitText ??
                describePick({
                  askedKey,
                  teamKey,
                  originalKey,
                  // Looking at the original is a choice, not a change that failed.
                  keyOnScreen: original?.isShown ? askedKey : keyOnScreen,
                  doubtfulKeys,
                })
              }
              onSelect={onPickKey}
            />
          )}
          {fixedReason && !hasPanelButtons ? null : (
          <div className="flex flex-wrap items-center gap-1.5">
            {chords ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 max-[559px]:px-2"
                onClick={chords.onOpen}
              >
                {chords.label}
              </Button>
            ) : null}
            {onEditTeamKey ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 max-[559px]:px-2"
                onClick={() => onEditTeamKey(isInDoubt ? undefined : litKey)}
              >
                Change the team's key
              </Button>
            ) : null}
            {doneButton}
          </div>
          )}
        </div>
      </>
    );
  }

  return (
    <div
      className="absolute bottom-3 left-2 z-60 flex flex-col items-start gap-1.5 max-[559px]:flex-row-reverse max-[559px]:items-end"
      {...penTap}
    >
      {original ? (
        <button
          type="button"
          aria-label="Show the original chart"
          aria-pressed={original.isShown}
          onClick={original.onToggle}
          className={cn(
            TILE,
            "h-[52px] gap-0.5 transition-[opacity,transform] group-data-resting/viewer:pointer-events-none group-data-resting/viewer:opacity-0",
            original.isShown ? "border-honey text-honey" : "border-hairline text-fg-muted",
          )}
        >
          <FileImageIcon className="h-4.5 w-4.5" strokeWidth={1.75} />
          <span className="text-label leading-tight tracking-normal">Original</span>
        </button>
      ) : null}
      <button
        ref={tileRef}
        type="button"
        aria-label={[
          isInDoubt
            ? `Key not sure, ${doubtfulKeys.join(" or ")}`
            : keyOnScreen
              ? `Key ${keyOnScreen}`
              : "Key",
          isChanging ? `changing to ${askedKey}` : "",
          fret ? `capo ${fret}` : "",
          isOffTeam ? `the team plays in ${teamKey}` : isOnTeamKey ? "the team's key" : "",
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
          "relative min-h-[56px] gap-0.5 py-1.5",
          // Beside the key instead of under it, so the button stays low enough to leave the page alone.
          isOffTeam && "min-[560px]:flex-row min-[560px]:gap-3 min-[560px]:px-3.5",
          isOwnKeyOnScreen ? "border-honey text-honey" : "border-hairline text-fg",
        )}
      >
        {isNoticeResting ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-coral animate-in fade-in-0 duration-fast motion-reduce:animate-none"
          />
        ) : null}
        {isInDoubt ? (
          <>
            <span className="font-mono text-3xl font-semibold leading-none tracking-normal">?</span>
            {isOffTeam ? null : (
              <span className="font-mono text-label leading-tight tracking-normal">
                {doubtfulKeys.join(" or ")}
              </span>
            )}
          </>
        ) : isChanging && keyOnScreen ? (
          <span className="font-mono text-title leading-tight">
            {keyOnScreen}→{askedKey}
          </span>
        ) : (
          <span className="font-mono text-3xl font-semibold leading-none tracking-normal">
            {keyOnScreen || <Music2Icon className="h-5 w-5" strokeWidth={1.75} />}
          </span>
        )}
        {isOnTeamKey ? (
          <span className="text-body leading-tight tracking-normal text-fg-muted">Team</span>
        ) : null}
        {isOffTeam ? (
          <span className="flex flex-col items-center gap-0.5 min-[560px]:items-start">
            {isInDoubt ? (
              <span className="font-mono text-label leading-tight tracking-normal">
                {doubtfulKeys.join(" or ")}
              </span>
            ) : null}
            {fret ? (
              <span className="text-title font-medium leading-tight tracking-normal">
                Capo {fret}
              </span>
            ) : null}
            <span className="text-body leading-tight tracking-normal text-fg-muted">
              Team {teamKey}
            </span>
          </span>
        ) : null}
      </button>
    </div>
  );
}

export { ViewerKeys };
