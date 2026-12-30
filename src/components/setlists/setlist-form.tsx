import { MAX_TITLE_LENGTH } from "@/lib/limits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Setlist } from "@/types";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format } from "date-fns";
import { CalendarIcon, Loader2Icon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface SetlistFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  setlist?: Setlist;
  /** What a new setlist's name starts as. */
  initialName?: string;
  onSubmit: (setlist: Partial<Setlist>) => Promise<void> | void;
}

/** The coming Sunday, or the given day when it is one. */
function nextSunday(from: Date): Date {
  const date = new Date(from);
  date.setDate(date.getDate() + ((7 - date.getDay()) % 7));

  return date;
}

export function SetlistForm({
  open,
  onOpenChange,
  setlist,
  initialName = "",
  onSubmit,
}: SetlistFormProps) {
  const initialize = useCallback(() => {
    return {
      name: setlist?.name || initialName,
      date: setlist?.date ? new Date(setlist.date) : nextSunday(new Date()),
    };
  }, [setlist, initialName]);

  const [openedWith, setOpenedWith] = useState(initialize);
  const [name, setName] = useState(initialize().name);
  const [date, setDate] = useState<Date | undefined>(initialize().date);
  const [nameError, setNameError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const isOpening = open && !wasOpenRef.current;

    wasOpenRef.current = open;

    if (!open) {
      setIsCalendarOpen(false);
      setNameError(null);
      setDateError(null);
      return;
    }

    // The setlist can refresh while the form is open, and that must not replace what was typed.
    if (!isOpening) {
      return;
    }

    const init = initialize();
    setOpenedWith(init);
    setName(init.name);
    setDate(init.date);
  }, [open, initialize]);

  const handleSubmit = async (eventArgs: React.FormEvent) => {
    eventArgs.preventDefault();
    setNameError(null);
    setDateError(null);

    if (!name.trim()) {
      setNameError("Name is required.");
      return;
    }

    if (!date) {
      setDateError("Pick a date.");
      return;
    }

    setIsSubmitting(true);

    try {
      await Promise.resolve(
        onSubmit({
          name: setlist && name === openedWith.name ? undefined : name,
          date:
            setlist && date.getTime() === openedWith.date.getTime()
              ? undefined
              : date.toISOString(),
        })
      );
      onOpenChange(false);
    } catch (error) {
      console.error(error);
      toast.error("Couldn't save setlist");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen && isCalendarOpen) {
      setIsCalendarOpen(false);
      setTimeout(() => onOpenChange(false), 0);
      return;
    }

    onOpenChange(newOpen);
  };

  const isEditing = Boolean(setlist);
  const isMobile = useIsMobile();

  return (
    <Drawer
      open={open}
      onOpenChange={handleOpenChange}
      direction={isMobile ? "bottom" : "right"}
      shouldScaleBackground={false}
    >
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{isEditing ? "Edit setlist" : "New setlist"}</DrawerTitle>
          <DrawerDescription>
            {isEditing
              ? "Update name and date."
              : "Name the service and pick a date."}
          </DrawerDescription>
        </DrawerHeader>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-5"
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              maxLength={MAX_TITLE_LENGTH}
              value={name}
              onChange={(eventArgs) => {
                setName(eventArgs.target.value);
                if (nameError) {
                  setNameError(null);
                }
              }}
              placeholder="Sunday morning service"
              autoFocus
              aria-invalid={Boolean(nameError)}
              required
            />
            {nameError ? (
              <p className="text-label text-coral">{nameError}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="date">Date</Label>
            <Popover
              open={isCalendarOpen}
              onOpenChange={setIsCalendarOpen}
              modal={true}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  id="date"
                  className={cn(
                    "flex h-[34px] w-full items-center gap-2.5 rounded-md touch:h-11 touch:[&_svg]:h-[18px] touch:[&_svg]:w-[18px]",
                    "border border-hairline bg-surface-sunken px-3",
                    "text-body text-fg transition-colors duration-fast ease-out-quart",
                    "hover:border-hairline-strong",
                    "focus-visible:outline-hidden focus-visible:border-hairline-strong",
                    "focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-1 focus-visible:ring-offset-surface-overlay",
                    !date && "text-fg-dim"
                  )}
                >
                  <CalendarIcon
                    className="h-3.5 w-3.5 shrink-0 text-fg-dim"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">
                    {date
                      ? format(
                          date,
                          isMobile ? "EEE, MMM d, yyyy" : "EEEE, MMMM d, yyyy"
                        )
                      : "Pick a date"}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent
                className="w-auto p-0"
                align={isMobile ? "center" : "start"}
                side="bottom"
              >
                <Calendar
                  mode="single"
                  selected={date}
                  onSelect={(newDate) => {
                    setDate(newDate);
                    setDateError(null);
                    setIsCalendarOpen(false);
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            {dateError ? (
              <p className="text-label text-coral">{dateError}</p>
            ) : null}
          </div>
        </form>

        <DrawerFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={isSubmitting}
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={(eventArgs) => {
              const form = (eventArgs.currentTarget as HTMLButtonElement).closest("[data-slot=drawer-content]")?.querySelector("form");
              form?.requestSubmit();
            }}
          >
            {isSubmitting ? (
              <>
                <Loader2Icon
                  className="h-3 w-3 animate-spin"
                  strokeWidth={1.75}
                />
                Saving
              </>
            ) : isEditing ? (
              "Save changes"
            ) : (
              "Create setlist"
            )}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
