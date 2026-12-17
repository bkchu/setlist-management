import { useEffect, useMemo, useState } from "react";
import { Setlist } from "@/types";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Plus } from "lucide-react";
import { SetlistForm } from "./setlist-form";
import { format, isToday, isTomorrow, isYesterday, startOfDay } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { SetlistSearchCombobox } from "./setlist-search-combobox";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { pluralize } from "@/lib/pluralize";

interface SetlistListProps {
  setlists: Setlist[];
  isLoading?: boolean;
  onAddSetlist: (setlist: Partial<Setlist>) => void;
  onEditSetlist: (id: string, setlist: Partial<Setlist>) => void;
  onDeleteSetlist: (id: string) => void;
}

function formatRelativeDate(dateStr: string): {
  label: string;
  isRelative: boolean;
} {
  const date = new Date(dateStr);

  if (isToday(date)) {
    return { label: "Today", isRelative: true };
  }

  if (isTomorrow(date)) {
    return { label: "Tomorrow", isRelative: true };
  }

  if (isYesterday(date)) {
    return { label: "Yesterday", isRelative: true };
  }

  return { label: format(date, "MMM d"), isRelative: false };
}

function isUpcoming(dateStr: string): boolean {
  const date = startOfDay(new Date(dateStr));
  const today = startOfDay(new Date());
  return date >= today;
}

export function SetlistList({
  setlists,
  isLoading = false,
  onAddSetlist,
  onEditSetlist,
  onDeleteSetlist,
}: SetlistListProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSetlist, setEditingSetlist] = useState<Setlist | null>(null);
  const [deletingSetlist, setDeletingSetlist] = useState<Setlist | null>(null);

  const shouldOpenNew = useLocation({
    select: (location) => Boolean(location.state.openNew),
  });
  const navigate = useNavigate();

  useEffect(() => {
    if (!shouldOpenNew) {
      return;
    }

    setEditingSetlist(null);
    setIsFormOpen(true);
    navigate({ to: ".", replace: true });
  }, [shouldOpenNew, navigate]);

  const sortedSetlists = useMemo(() => {
    return [...setlists].sort((setlistA, setlistB) => {
      const dateA = new Date(setlistA.date).getTime();
      const dateB = new Date(setlistB.date).getTime();
      return dateB - dateA;
    });
  }, [setlists]);

  const handleAddSubmit = async (setlistData: Partial<Setlist>) => {
    await Promise.resolve(onAddSetlist(setlistData));
    setIsFormOpen(false);
    setEditingSetlist(null);
  };

  const handleEditSubmit = async (setlistData: Partial<Setlist>) => {
    if (editingSetlist) {
      await Promise.resolve(onEditSetlist(editingSetlist.id, setlistData));
      setIsFormOpen(false);
      setEditingSetlist(null);
    }
  };

  const handleConfirmDelete = () => {
    if (deletingSetlist) {
      onDeleteSetlist(deletingSetlist.id);
    }

    setDeletingSetlist(null);
  };

  const handleOpenAddForm = () => {
    setEditingSetlist(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (setlist: Setlist) => {
    setEditingSetlist(setlist);
    setTimeout(() => setIsFormOpen(true), 0);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingSetlist(null);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar */}
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <SetlistSearchCombobox setlists={setlists} />
        </div>
      </div>

      {isLoading ? (
        <ul className="border-t border-hairline">
          {Array.from({ length: 6 }).map((_, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-3 border-b border-hairline px-2 py-3"
            >
              <Skeleton className="h-4 flex-1 max-w-[60%]" />
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-12" />
            </li>
          ))}
        </ul>
      ) : sortedSetlists.length === 0 ? (
        <div className="border-t border-hairline py-16 text-center">
          <p className="text-body text-fg-muted">
            Setlists are services. Create the first one.
          </p>
          <div className="mt-4">
            <Button onClick={handleOpenAddForm} variant="outline">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              New setlist
            </Button>
          </div>
        </div>
      ) : (
        <ul className="border-t border-hairline">
          <AnimatePresence>
            {sortedSetlists.map((setlist) => {
              const upcoming = isUpcoming(setlist.date);
              const { label: dateLabel, isRelative } = formatRelativeDate(
                setlist.date
              );
              const isEmpty = setlist.songs.length === 0;

              return (
                <motion.li
                  key={setlist.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="border-b border-hairline"
                >
                  <Link
                    to="/setlist/$id"
                    params={{ id: setlist.id }}
                    className="group flex items-center gap-2 sm:gap-3 px-1.5 sm:px-2 py-3 w-full overflow-hidden transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
                  >
                    {/* Name. min-w-0 + overflow:hidden on parent forces
                        the flex item to shrink so truncate (ellipsis) kicks in.
                        title attribute exposes full text on hover + to assistive
                        tech (WCAG 1.4.10 mitigation). */}
                    <span
                      title={setlist.name}
                      className="min-w-0 flex-1 block overflow-hidden text-ellipsis whitespace-nowrap text-title text-fg"
                    >
                      {setlist.name}
                    </span>

                    {/* Song count or empty warning. Number-only on mobile to
                        save horizontal space for the date + kebab. */}
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap font-mono text-label tabular-nums",
                        isEmpty ? "text-coral" : "text-fg-dim"
                      )}
                    >
                      {isEmpty
                        ? "empty"
                        : pluralize(setlist.songs.length, "song")}
                    </span>

                    {/* Date */}
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap text-mono w-12 sm:w-14 text-right",
                        isRelative && upcoming
                          ? "text-honey"
                          : "text-fg-muted"
                      )}
                    >
                      {dateLabel}
                    </span>

                    {/* Actions */}
                    <div
                      className="shrink-0 mouse:opacity-0 mouse:group-hover:opacity-100 mouse:focus-within:opacity-100 transition-opacity duration-fast ease-out-quart"
                      onClick={(eventArgs) => eventArgs.preventDefault()}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Actions"
                          >
                            <MoreHorizontal
                              className="h-3.5 w-3.5"
                              strokeWidth={1.75}
                            />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => handleOpenEditForm(setlist)}
                          >
                            Edit details
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-coral focus:text-coral data-[highlighted]:text-coral"
                            onSelect={() => setDeletingSetlist(setlist)}
                          >
                            Delete setlist
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <SetlistForm
        open={isFormOpen}
        onOpenChange={(open) => {
          if (!open) {
            handleCloseForm();
          }
        }}
        setlist={editingSetlist ?? undefined}
        onSubmit={editingSetlist ? handleEditSubmit : handleAddSubmit}
      />

      <AlertDialog
        open={Boolean(deletingSetlist)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingSetlist(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete setlist?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes{" "}
              <span className="text-fg">{deletingSetlist?.name}</span> and its
              song order. The songs stay in your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
