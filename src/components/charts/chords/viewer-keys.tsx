import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ChevronDownIcon,
  FileImageIcon,
  Loader2Icon,
  Music2Icon,
  PencilIcon,
  UsersIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { KeyGrid, KeyStepper } from "@/components/songs/key-picker";
import { Button } from "@/components/ui/button";
import type { usePenTap } from "@/components/charts/ink/use-pen-tap";
import { getCapoFret, isSameKey } from "@/lib/chords/chord";
import { describePreview, listPitches } from "@/lib/chords/key-steps";
import { cn } from "@/lib/utils";
import { CapoPicker } from "./capo-picker";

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
  /** Opens where the team's key is changed, with a key to start from when someone means the one they are looking at; missing where no setlist sets one. */
  onEditTeamKey?: (suggestedKey: string | undefined) => void;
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
  "inline-flex min-w-[68px] items-center justify-center rounded-xl border bg-surface-overlay shadow-ambient-modal transition-transform duration-fast ease-out-quart active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** The parts of the panel that stay away until someone asks for them; one at a time, so it never grows over the chart. */
type Section = "keys" | "more";
type PickInput = Pick<ViewerKeysProps, "askedKey" | "teamKey" | "originalKey" | "keyOnScreen">;
type MoreItemProps = { icon: LucideIcon; label: string; onClick: () => void };
type SectionButtonProps = {
  label: string;
  isOpen: boolean;
  /** Something in there is waiting for an answer. */
  hasNews?: boolean;
  onClick: () => void;
};

/** Says what the picked key means, or that the page is not in it; nothing while the page shows what the team plays. */
function describePick({
  askedKey,
  teamKey,
  originalKey,
  keyOnScreen,
}: PickInput): string | undefined {
  if (keyOnScreen && !isSameKey(keyOnScreen, askedKey)) {
    return `The chart is still in ${keyOnScreen}.`;
  }

  if (!teamKey) {
    return describePreview(originalKey, askedKey);
  }

  if (isSameKey(askedKey, teamKey)) {
    return undefined;
  }

  const fret = getCapoFret(teamKey, askedKey);

  return fret
    ? `Put the capo on fret ${fret} and play what you see. It sounds in ${teamKey}.`
    : `You switched your chart to ${askedKey}.`;
}

/** Says how the chords on the page differ from the song's key, or nothing when they don't. */
function getPageNote({
  askedKey,
  teamKey,
  keyOnScreen,
}: PickInput): { title: string; detail?: string } | undefined {
  if (!teamKey || !keyOnScreen || isSameKey(keyOnScreen, teamKey)) {
    return undefined;
  }

  if (!isSameKey(keyOnScreen, askedKey)) {
    return { title: `Chart in ${keyOnScreen}` };
  }

  const fret = getCapoFret(teamKey, keyOnScreen);

  return fret
    ? { title: `Capo ${fret}`, detail: `${keyOnScreen} shapes` }
    : { title: `Shown in ${keyOnScreen}`, detail: "You changed it" };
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
  const isInDoubt = doubtfulKeys.length > 0;
  const isOwnKeyOnScreen =
    Boolean(teamKey) &&
    !isInDoubt &&
    keyOnScreen === askedKey &&
    !isSameKey(askedKey, teamKey ?? "");
  const pageNote = isInDoubt
    ? undefined
    : teamKey && isChanging
      ? { title: "Changing", detail: undefined }
      : getPageNote({ askedKey, teamKey, originalKey, keyOnScreen });
  // A key that could not be shown must not look picked while the page is in another.
  const isStuck =
    !isChanging &&
    !isInDoubt &&
    !original?.isShown &&
    Boolean(keyOnScreen) &&
    !isSameKey(keyOnScreen, askedKey);
  const litKey = isStuck ? keyOnScreen : askedKey;
  // The large letter is always the song's key, whatever chords this person reads.
  const songKey = keyOnScreen && teamKey ? teamKey : keyOnScreen;
  const homeKey = teamKey ?? originalKey;
  // "No capo" is the way back from a capo.
  const isAway =
    Boolean(homeKey) &&
    !isInDoubt &&
    !isSameKey(litKey, homeKey ?? "") &&
    !(teamKey && getCapoFret(teamKey, litKey));
  // With one key possible, or none settled yet, there is nothing to pick.
  const canPick = !fixedReason && !isInDoubt;
  // Once it shows, the notice has the way back.
  const canShowOriginal = Boolean(original) && !original?.isShown;
  const hasMore = Boolean(canShowOriginal || chords || (teamKey && canPick));
  const isKeysOpen = openSection === "keys";
  const meaning =
    waitText ??
    describePick({
      askedKey,
      teamKey,
      originalKey,
      // Looking at the original is a choice, not a change that failed.
      keyOnScreen: original?.isShown ? askedKey : keyOnScreen,
    });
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
          {teamKey ? (
            <div className="flex items-center gap-3">
              <span className="min-w-9 text-center font-mono text-3xl font-semibold leading-none text-fg">
                {teamKey}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body leading-snug text-fg">Song key</p>
                <p className="text-label text-fg-muted">The team plays in {teamKey}.</p>
              </div>
              {onEditTeamKey ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 shrink-0"
                  aria-label="Change the key for the whole team"
                  onClick={() => onEditTeamKey(undefined)}
                >
                  Change key
                </Button>
              ) : null}
            </div>
          ) : null}
          {notice}
          {canPick || notice ? null : (
            <p className="text-body text-fg">
              {fixedReason ?? "First, set the key this chart is written in."}
            </p>
          )}
          {teamKey && canPick ? (
            <CapoPicker teamKey={teamKey} shownKey={litKey} onPick={onPickKey} />
          ) : null}
          {canPick && teamKey && meaning && !isKeysOpen ? (
            <p
              // The seconds of a wait would interrupt a screen reader every time they change.
              role={waitText ? undefined : "status"}
              className="flex items-center gap-2 text-body leading-snug text-fg"
            >
              {waitText ? (
                <Loader2Icon
                  className="h-3.5 w-3.5 shrink-0 animate-spin text-honey motion-reduce:animate-none"
                  strokeWidth={1.75}
                />
              ) : null}
              {meaning}
            </p>
          ) : null}
          {canPick && (isKeysOpen || !teamKey) ? (
            <KeyStepper
              selectedKey={litKey}
              onSelect={onPickKey}
              keys={keys}
              isWaiting={Boolean(waitText)}
              detail={meaning ?? "Only you see changes here."}
              list={
                teamKey
                  ? undefined
                  : { isOpen: isKeysOpen, onToggle: () => toggleSection("keys") }
              }
            />
          ) : null}
          {canPick && isKeysOpen ? (
            <KeyGrid
              selectedKey={litKey}
              onSelect={onPickKey}
              keys={keys}
              uploadedKeys={uploadedKeys}
              teamKey={teamKey}
            />
          ) : null}
          {canPick && isKeysOpen && teamKey && onEditTeamKey && !isSameKey(litKey, teamKey) ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 self-start"
              onClick={() => onEditTeamKey(litKey)}
            >
              <UsersIcon className="h-4 w-4" strokeWidth={1.75} />
              Change the whole team to {litKey}
            </Button>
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
              {teamKey && canPick ? (
                <MoreItem
                  icon={Music2Icon}
                  label="See it in another key"
                  onClick={() => setOpenSection("keys")}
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
                onClick={() => onPickKey(teamKey ? undefined : originalKey)}
              >
                Back to {homeKey}
              </Button>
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
            : songKey
              ? `Key ${songKey}`
              : "Key",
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
          isOwnKeyOnScreen ? "border-honey" : "border-hairline",
        )}
      >
        {isNoticeResting ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-coral animate-in fade-in-0 duration-fast motion-reduce:animate-none"
          />
        ) : null}
        <span className="flex min-w-9 flex-col items-center gap-0.5 text-fg">
          {isChanging && !teamKey && keyOnScreen && !isInDoubt ? (
            <span className="font-mono text-title leading-tight">
              {keyOnScreen}→{askedKey}
            </span>
          ) : (
            <span className="font-mono text-3xl font-semibold leading-none tracking-normal">
              {isInDoubt ? "?" : songKey || <Music2Icon className="h-5 w-5" strokeWidth={1.75} />}
            </span>
          )}
          <span className="whitespace-nowrap text-label leading-tight tracking-normal text-fg-muted">
            {isInDoubt ? "Which key?" : "Key"}
          </span>
        </span>
        {pageNote ? (
          <span
            className={cn(
              "flex flex-col items-start gap-0.5 whitespace-nowrap border-l border-hairline pl-3 text-left tracking-normal",
              isOwnKeyOnScreen ? "text-honey" : "text-fg",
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
