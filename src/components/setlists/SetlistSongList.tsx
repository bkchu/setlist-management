import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Edit as EditIcon,
  Trash2Icon,
  GripVertical,
  PlusIcon,
  Loader2Icon,
  PlayIcon,
} from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useDroppable } from "@dnd-kit/core";
import React from "react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { OwnChart } from "@/lib/chords/chart-notice";
import type { KeyChangeLine } from "@/lib/setlist-keys";
import { formatVideoTime } from "@/lib/song-video";
import { cn } from "@/lib/utils";
import { SetlistSong } from "@/types";
import type { RowState } from "@/types/setlist-readiness";
import { SetlistRowBlocker, SetlistRowDoubt, SetlistRowKey } from "./SetlistRowChip";
import { SetlistRowLine } from "./setlist-row-line";
import { SetlistRowMemo } from "./SetlistRowMemo";

/**
 * Setlist song list — the document layout. Hairline-separated rows,
 * mono key chip, ghost row actions visible at hover.
 */

const EndDropZone = React.memo(function EndDropZone() {
  const { setNodeRef, isOver } = useDroppable({ id: "end-drop-zone" });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative transition-all duration-fast ease-out-quart",
        isOver ? "h-8" : "h-3"
      )}
    >
      {isOver ? (
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-honey" />
      ) : null}
    </div>
  );
});

interface SetlistSongRowProps {
  song: SetlistSong;
  index: number;
  onReorder: (songId: string, direction: "up" | "down") => void;
  onEdit: (song: SetlistSong) => void;
  onRemove: (songId: string) => void;
  onResolveBlocker?: (setlistSongId: string, target: "pick-key" | "add-chart") => void;
  /** Goes through the chords the app guessed at in a song's chart. */
  onCheckChords?: (setlistSongId: string) => void;
  onWatch?: (song: SetlistSong) => void;
  isOverlay?: boolean;
  rowState: RowState;
  /** The last change of the team's key. */
  keyChange?: KeyChangeLine;
  /** Gives everyone the key back that the song had before. */
  onUndoKey?: (songId: string, key: string) => void;
  /** Says how this person's chart differs from the team's, when it does. */
  ownChart?: OwnChart;
  onUseTeamKey?: (songId: string) => void;
}

const SetlistSongRow = React.memo(function SetlistSongRow({
  song,
  index,
  onReorder,
  onEdit,
  onRemove,
  onResolveBlocker = () => {},
  onCheckChords = () => {},
  onWatch,
  isOverlay = false,
  rowState,
  keyChange,
  onUndoKey,
  ownChart,
  onUseTeamKey,
}: SetlistSongRowProps) {
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: song.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const selectedKey = (song.key ?? "").trim();
  const hasKey = selectedKey !== "";

  // Radix leaves the page unclickable when a dialog opens in the same tick its dropdown menu closes.
  const handleMenuEdit = () => {
    setTimeout(() => onEdit(song), 0);
  };

  const handleMenuRemove = () => {
    setTimeout(() => setShowRemoveDialog(true), 0);
  };

  const handleConfirmRemove = async () => {
    setIsRemoving(true);
    try {
      await Promise.resolve(onRemove(song.id));
    } finally {
      setIsRemoving(false);
      setShowRemoveDialog(false);
    }
  };

  if (isOverlay) {
    return (
      <div className="flex items-center gap-3 rounded-md border border-hairline bg-surface-overlay p-3 shadow-ambient-modal cursor-grabbing">
        <GripVertical className="h-4 w-4 text-fg-muted" strokeWidth={1.75} />
        <span className="text-mono text-fg-dim w-5 text-right">{index + 1}</span>
        <div className="min-w-0">
          <p className="text-title text-fg truncate">{song.song.title}</p>
          {song.song.artist ? (
            <p className="text-label text-fg-muted truncate">
              {song.song.artist}
            </p>
          ) : null}
        </div>
        {hasKey ? (
          <span className="ml-auto inline-flex items-center rounded-sm border border-hairline px-1.5 py-0.5 font-mono text-label text-fg">
            {selectedKey}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <motion.div
        ref={setNodeRef}
        style={{
          ...style,
          touchAction: "manipulation",
        }}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        layout
        transition={{ duration: 0.15, ease: [0.25, 1, 0.5, 1] }}
        className={cn(
          "group relative border-b border-hairline px-2 py-3 sm:flex sm:items-start sm:gap-3",
          // On a phone the longer lines run below the key as well, or each would break in two.
          "max-sm:grid max-sm:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-2",
          "transition-colors duration-fast ease-out-quart",
          "hover:bg-surface-elevated",
          isDragging && "opacity-40",
          isOver && "bg-surface-elevated"
        )}
      >
        {isOver ? (
          <div className="absolute -top-px inset-x-0 h-px bg-honey" />
        ) : null}

        {/* Drag handle */}
        <button
          type="button"
          aria-label="Reorder"
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing text-fg-dim hover:text-fg-muted touch-manipulation -m-1 p-1 inline-flex items-center justify-center tap-target sm:my-0 sm:h-11"
          style={{ touchAction: "none" }}
        >
          <GripVertical
            className="h-3.5 w-3.5 touch:h-5 touch:w-5"
            strokeWidth={1.75}
          />
        </button>

        {/* Position number (mono) */}
        <span className="text-mono text-fg-dim w-4 text-right sm:w-6 sm:leading-[44px] shrink-0">
          {index + 1}
        </span>

        {/* Title + meta */}
        <div className="min-w-0 flex-1 max-sm:contents sm:flex sm:flex-col sm:gap-1.5">
          <div className="flex min-w-0 flex-col gap-1 sm:min-h-11 sm:justify-center">
            <div className="flex min-w-0 items-baseline gap-2">
              <span
                title={song.song.title}
                className="min-w-0 text-title text-fg max-sm:line-clamp-2 sm:block sm:truncate"
              >
                {song.song.title}
              </span>
              {song.song.artist ? (
                <span className="text-label text-fg-muted truncate hidden sm:inline">
                  · {song.song.artist}
                </span>
              ) : null}
            </div>
            <SetlistRowMemo memo={rowState.memo} />
          </div>
          <div className="flex min-w-0 flex-col gap-2 empty:hidden max-sm:col-start-3 max-sm:-col-end-1 max-sm:row-start-2">
            <SetlistRowBlocker
              state={rowState.readiness}
              onFixChart={() => onResolveBlocker(song.id, "add-chart")}
            />
            {rowState.doubt ? (
              <SetlistRowDoubt count={rowState.doubt.count} onCheck={() => onCheckChords(song.id)} />
            ) : null}
            {keyChange ? (
              <SetlistRowLine
                text={keyChange.text}
                isOld={keyChange.isOld}
                actionLabel={
                  keyChange.undoKey ? `Back to ${keyChange.undoKey} for everyone` : undefined
                }
                onAction={() => keyChange.undoKey && onUndoKey?.(song.songId, keyChange.undoKey)}
              />
            ) : null}
            {ownChart ? (
              <SetlistRowLine
                text={ownChart.text}
                actionLabel={ownChart.undoLabel}
                onAction={() => onUseTeamKey?.(song.songId)}
              />
            ) : null}
            {song.video && onWatch ? (
              <button
                type="button"
                onClick={() => onWatch(song)}
                // Reaches 44px for a finger without making the row taller.
                className="relative inline-flex items-center gap-1.5 self-start rounded-sm text-body leading-snug text-fg transition-colors duration-fast ease-out-quart after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] hover:text-honey focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey"
              >
                <PlayIcon className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.75} />
                {song.video.startSeconds > 0
                  ? `Watch from ${formatVideoTime(song.video.startSeconds)}`
                  : "Watch the video"}
              </button>
            ) : null}
            {song.notes ? (
              <p className="line-clamp-2 whitespace-pre-line text-body leading-snug text-fg-muted wrap-anywhere">
                <span className="text-fg-dim">Notes </span>
                {song.notes.trim()}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center max-sm:col-start-4 max-sm:row-start-1">
          <SetlistRowKey
            state={rowState.readiness}
            onPickKey={() => onResolveBlocker(song.id, "pick-key")}
          />
        </div>

        {/* Row actions. Touch and narrow screens: single overflow menu. Wide
            screens with a mouse: inline icons, hover-revealed. */}
        <div className="md:mouse:hidden flex shrink-0 items-center sm:h-11 max-sm:col-start-5 max-sm:row-start-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Song actions"
              >
                <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => onReorder(song.id, "up")}
                disabled={index === 0}
              >
                <ArrowUpIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                Move up
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onReorder(song.id, "down")}>
                <ArrowDownIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                Move down
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleMenuEdit}>
                <EditIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                Edit key, video &amp; notes
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-coral focus:text-coral data-highlighted:text-coral"
                onSelect={handleMenuRemove}
              >
                <Trash2Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                Remove from setlist
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="hidden md:mouse:flex h-11 items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-fast ease-out-quart">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onReorder(song.id, "up")}
                disabled={index === 0}
              >
                <ArrowUpIcon className="h-3 w-3" strokeWidth={1.75} />
                <span className="sr-only">Move up</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Move up</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onReorder(song.id, "down")}
              >
                <ArrowDownIcon className="h-3 w-3" strokeWidth={1.75} />
                <span className="sr-only">Move down</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Move down</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onEdit(song)}
              >
                <EditIcon className="h-3 w-3" strokeWidth={1.75} />
                <span className="sr-only">Edit</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Edit key, video &amp; notes</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="destructive"
                size="icon-sm"
                onClick={() => setShowRemoveDialog(true)}
              >
                <Trash2Icon className="h-3 w-3" strokeWidth={1.75} />
                <span className="sr-only">Remove</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Remove from setlist</TooltipContent>
          </Tooltip>
        </div>
      </motion.div>

      <AlertDialog open={showRemoveDialog} onOpenChange={setShowRemoveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove from setlist?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="text-fg">{song.song.title}</span> will be
              removed from this setlist. The song stays in your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRemoving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRemove}
              disabled={isRemoving}
            >
              {isRemoving ? (
                <>
                  <Loader2Icon className="h-3 w-3 animate-spin" />
                  Removing
                </>
              ) : (
                "Remove"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});

interface SetlistSongListProps {
  songs: SetlistSong[];
  onReorder: (songId: string, direction: "up" | "down") => void;
  onEdit: (song: SetlistSong) => void;
  onRemove: (songId: string) => void;
  onAdd?: () => void;
  rowsBySetlistSongId?: ReadonlyMap<string, RowState>;
  /** The last change of each song's key, by song id. */
  keyChanges?: ReadonlyMap<string, KeyChangeLine>;
  onUndoKey?: (songId: string, key: string) => void;
  /** Says how this person's charts differ from the team's, by song id. */
  ownCharts?: ReadonlyMap<string, OwnChart>;
  /** Puts a person's own chart back in the team's key. */
  onUseTeamKey?: (songId: string) => void;
  onResolveBlocker?: (setlistSongId: string, target: "pick-key" | "add-chart") => void;
  /** Goes through the chords the app guessed at in a song's chart. */
  onCheckChords?: (setlistSongId: string) => void;
  /** Plays a song's video. */
  onWatch?: (song: SetlistSong) => void;
}

export const SetlistSongList = React.memo(function SetlistSongList({
  songs,
  onReorder,
  onEdit,
  onRemove,
  onAdd,
  rowsBySetlistSongId = new Map(),
  keyChanges,
  onUndoKey,
  ownCharts,
  onUseTeamKey,
  onResolveBlocker = () => {},
  onCheckChords = () => {},
  onWatch,
}: SetlistSongListProps) {
  if (songs.length === 0) {
    return (
      <div className="border-t border-hairline">
        <div className="py-10 flex flex-col items-center gap-3">
          <p className="text-body text-fg-muted text-center">
            No songs yet. Add the first.
          </p>
          {onAdd ? (
            <Button onClick={onAdd}>
              <PlusIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add song
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-hairline" style={{ touchAction: "pan-y" }}>
      <AnimatePresence>
        {songs.map((song, index) => {
          const rowState = rowsBySetlistSongId.get(song.id) ?? {
            readiness: { kind: "no-key" as const },
            memo: { kind: "none" as const },
          };

          return (
            <SetlistSongRow
              key={song.id}
              song={song}
              index={index}
              onReorder={onReorder}
              onEdit={onEdit}
              onRemove={onRemove}
              onResolveBlocker={onResolveBlocker}
              onCheckChords={onCheckChords}
              keyChange={keyChanges?.get(song.songId)}
              onUndoKey={onUndoKey}
              ownChart={ownCharts?.get(song.songId)}
              onUseTeamKey={onUseTeamKey}
              onWatch={onWatch}
              rowState={rowState}
            />
          );
        })}
      </AnimatePresence>
      <EndDropZone />
    </div>
  );
});

