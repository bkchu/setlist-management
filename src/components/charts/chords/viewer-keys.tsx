import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDownIcon, FileImageIcon, Music2Icon, PencilIcon, UsersIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { KeyGrid, KeyStepper } from "@/components/songs/key-picker";
import { Button } from "@/components/ui/button";
import type { usePenTap } from "@/components/charts/ink/use-pen-tap";
import { getCapoFret, isSameKey, listCapoShapes } from "@/lib/chords/chord";
import { describePreview, listPitches } from "@/lib/chords/key-steps";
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
  original?: { isShown: boolean; onShow: () => void };
  /** Missing while the chart has no chords to work on. */
  chords?: { label: string; hasUnsure: boolean; onOpen: () => void };
  /** What the chart has to say; the panel covers the bar that says it otherwise. */
  notice?: ReactNode;
  /** The chart has something to say, and the bar that says it is put away. */
  isNoticeResting?: boolean;
  penTap: ReturnType<typeof usePenTap>;
}

const TILE =
  "inline-flex min-w-[68px] flex-col items-center justify-center rounded-xl border bg-surface-overlay shadow-ambient-modal transition-transform duration-fast ease-out-quart active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const CHIP =
  "flex min-h-11 items-center gap-2 rounded-md border px-3 text-body transition-colors duration-fast ease-out-quart focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey";

/** The parts of the panel that stay away until someone asks for them; one at a time, so it never grows over the chart. */
type Section = "keys" | "capo" | "more";
type PickInput = Pick<ViewerKeysProps, "askedKey" | "teamKey" | "originalKey" | "keyOnScreen">;
type MoreItemProps = { icon: LucideIcon; label: string; onClick: () => void };
type SectionButtonProps = {
  label: string;
  isOpen: boolean;
  /** Something in there is waiting for an answer. */
  hasNews?: boolean;
  onClick: () => void;
};

/** Says what the picked key means next to the team's, or that the page is not in it. */
function describePick({ askedKey, teamKey, originalKey, keyOnScreen }: PickInput): string {
  if (keyOnScreen && !isSameKey(keyOnScreen, askedKey)) {
    return `The chart is still in ${keyOnScreen}.`;
  }

  if (!teamKey) {
    return describePreview(originalKey, askedKey);
  }

  if (isSameKey(askedKey, teamKey)) {
    return "The team's key. Only you see changes.";
  }

  const fret = getCapoFret(teamKey, askedKey);

  return fret
    ? `Capo ${fret} to match the team. Only you see this.`
    : `The team plays in ${teamKey}. Only you see this.`;
}

/** One line of the "More" list. */
function MoreItem({ icon: Icon, label, onClick }: MoreItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-body text-fg transition-colors duration-fast ease-out-quart hover:bg-surface-elevated focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-honey"
    >
      <Icon className="h-4 w-4 shrink-0 text-fg-muted" strokeWidth={1.75} />
      {label}
    </button>
  );
}

/** Opens and closes one part of the key panel. */
function SectionButton({ label, isOpen, hasNews, onClick }: SectionButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-expanded={isOpen}
      className={cn("relative h-11 gap-1.5 px-3 max-[559px]:gap-1 max-[559px]:px-2!", isOpen && "bg-surface-elevated text-fg")}
      onClick={onClick}
    >
      {label}
      {hasNews ? <span aria-hidden className="absolute right-1 top-2 h-1.5 w-1.5 rounded-full bg-coral" /> : null}
      <ChevronDownIcon
        className={cn(
          "h-3.5 w-3.5 text-fg-muted transition-transform duration-fast ease-out-quart motion-reduce:transition-none",
          isOpen && "rotate-180",
        )}
        strokeWidth={1.75}
      />
    </Button>
  );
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
  const [openSection, setOpenSection] = useState<Section>();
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
  // The letter alone does not say what it is, and a key that is not the team's must not pass for it.
  const tileNote = isInDoubt
    ? "Which key?"
    : fret
      ? `Capo ${fret}`
      : isOffTeam && keyOnScreen && !isChanging
        ? `Team ${teamKey}`
        : "Key";
  const homeKey = teamKey ?? originalKey;
  const isAway = Boolean(homeKey) && !isInDoubt && !isSameKey(litKey, homeKey ?? "");
  // With one key possible, or none settled yet, there is nothing to step through.
  const canPick = !fixedReason && !isInDoubt;
  const capoShapes = teamKey && canPick ? listCapoShapes(teamKey) : [];
  // Once it shows, the notice has the way back.
  const canShowOriginal = Boolean(original) && !original?.isShown;
  const hasMore = Boolean(canShowOriginal || chords || onEditTeamKey);
  const keys = listPitches([litKey, teamKey, ...uploadedKeys]);

  const toggleSection = (section: Section) =>
    setOpenSection((current) => (current === section ? undefined : section));

  // The panel takes the button's place, so the keyboard would otherwise be left on nothing.
  useEffect(() => {
    if (isOpen) {
      // Every visit starts with the one thing most people came for.
      setOpenSection(undefined);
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
          className="absolute inset-x-2 bottom-3 z-60 flex flex-col gap-2 rounded-xl border border-hairline bg-surface-overlay p-3 shadow-ambient-modal outline-hidden animate-in fade-in-0 slide-in-from-bottom-2 duration-fast ease-out-quart motion-reduce:animate-none min-[560px]:right-auto min-[560px]:w-[460px]"
          {...penTap}
        >
          {notice}
          {canPick ? (
            <KeyStepper
              selectedKey={litKey}
              onSelect={onPickKey}
              keys={keys}
              isWaiting={Boolean(waitText)}
              detail={
                waitText ??
                describePick({
                  askedKey,
                  teamKey,
                  originalKey,
                  // Looking at the original is a choice, not a change that failed.
                  keyOnScreen: original?.isShown ? askedKey : keyOnScreen,
                })
              }
              list={{ isOpen: openSection === "keys", onToggle: () => toggleSection("keys") }}
            />
          ) : notice ? null : (
            <p className="text-body text-fg">
              {fixedReason ?? "First, set the key this chart is written in."}
            </p>
          )}
          {canPick && openSection === "keys" ? (
            <KeyGrid
              selectedKey={litKey}
              onSelect={onPickKey}
              keys={keys}
              uploadedKeys={uploadedKeys}
              teamKey={teamKey}
            />
          ) : null}
          {teamKey && openSection === "capo" ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Capo">
              {capoShapes.map(({ key, fret: capoFret }) => {
                const isPicked = litKey === key;

                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isPicked}
                    aria-label={`Capo ${capoFret}, play in ${key}`}
                    onClick={() => onPickKey(key)}
                    className={cn(
                      CHIP,
                      isPicked
                        ? "border-honey bg-honey-soft text-honey"
                        : "border-hairline text-fg hover:border-hairline-strong hover:bg-surface-elevated",
                    )}
                  >
                    <span className="font-mono text-title">{key}</span>
                    <span className={isPicked ? undefined : "text-fg-muted"}>Capo {capoFret}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {openSection === "more" ? (
            <div className="flex flex-col border-t border-hairline pt-1">
              {canShowOriginal ? (
                <MoreItem
                  icon={FileImageIcon}
                  label="Show the original chart"
                  onClick={() => {
                    original?.onShow();
                    onOpenChange(false);
                  }}
                />
              ) : null}
              {chords ? (
                <MoreItem icon={PencilIcon} label={chords.label} onClick={chords.onOpen} />
              ) : null}
              {onEditTeamKey ? (
                <MoreItem
                  icon={UsersIcon}
                  label="Change the team's key"
                  onClick={() => onEditTeamKey(isInDoubt ? undefined : litKey)}
                />
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-1 max-[559px]:gap-0.5">
            {isAway && canPick ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-3 max-[559px]:px-2!"
                onClick={() => onPickKey(teamKey ? undefined : homeKey)}
              >
                Back to {homeKey}
              </Button>
            ) : null}
            {capoShapes.length > 0 ? (
              <SectionButton
                label="Capo"
                isOpen={openSection === "capo"}
                onClick={() => toggleSection("capo")}
              />
            ) : null}
            {hasMore ? (
              <SectionButton
                label="More"
                hasNews={chords?.hasUnsure}
                isOpen={openSection === "more"}
                onClick={() => toggleSection("more")}
              />
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="ml-auto h-11 max-[559px]:px-3!"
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
          "relative min-h-[56px] gap-0.5 px-2 py-1.5",
          // Beside the key instead of under it, so a capo is large enough to read from a stand.
          fret && "min-[560px]:flex-row min-[560px]:gap-3 min-[560px]:px-3.5",
          isOwnKeyOnScreen ? "border-honey text-honey" : "border-hairline text-fg",
        )}
      >
        {isNoticeResting ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-coral animate-in fade-in-0 duration-fast motion-reduce:animate-none"
          />
        ) : null}
        {isChanging && keyOnScreen && !isInDoubt ? (
          <span className="font-mono text-title leading-tight">
            {keyOnScreen}→{askedKey}
          </span>
        ) : (
          <span className="font-mono text-3xl font-semibold leading-none tracking-normal">
            {isInDoubt ? "?" : keyOnScreen || <Music2Icon className="h-5 w-5" strokeWidth={1.75} />}
          </span>
        )}
        <span
          className={cn(
            "whitespace-nowrap leading-tight tracking-normal",
            fret ? "text-title font-medium" : "text-label text-fg-muted",
          )}
        >
          {tileNote}
        </span>
      </button>
    </div>
  );
}

export { ViewerKeys };
