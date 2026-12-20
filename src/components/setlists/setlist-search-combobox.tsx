import * as React from "react";
import { matchSorter } from "match-sorter";
import { useNavigate } from "@tanstack/react-router";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandItem,
  CommandGroup,
} from "@/components/ui/command";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const triggerClasses = cn(
  "flex h-[34px] w-full items-center gap-2.5 rounded-md touch:h-11 touch:[&_svg]:h-[18px] touch:[&_svg]:w-[18px]",
  "border border-hairline bg-surface-sunken px-3",
  "text-body text-fg",
  "transition-colors duration-fast ease-out-quart",
  "hover:border-hairline-strong",
  "focus-visible:outline-hidden focus-visible:border-hairline-strong",
  "focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-1 focus-visible:ring-offset-surface-base"
);
import { Setlist } from "@/types";
import { format } from "date-fns";

interface SetlistSearchComboboxProps {
  setlists: Setlist[];
}

export function SetlistSearchCombobox({
  setlists,
}: SetlistSearchComboboxProps) {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [isMobile, setIsMobile] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(max-width: 640px)");
    const update = (e: MediaQueryList | MediaQueryListEvent) => {
      const matches =
        "matches" in e ? e.matches : (e as MediaQueryList).matches;
      setIsMobile(matches);
    };
    update(mql);
    const listener = (e: MediaQueryListEvent) => update(e);
    mql.addEventListener?.("change", listener);
    return () => mql.removeEventListener?.("change", listener);
  }, []);

  React.useEffect(() => {
    if (!isMobile) return;
    if (open) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 50);
      return () => window.clearTimeout(id);
    } else {
      inputRef.current?.blur();
    }
  }, [isMobile, open]);

  // Mobile fuzzy search results
  const mobileResults: Setlist[] = React.useMemo(() => {
    if (!isMobile) return [];
    if (!query) return setlists.slice(0, 50);
    return matchSorter(setlists, query, {
      keys: ["name", "date"],
      threshold: matchSorter.rankings.CONTAINS,
    }).slice(0, 50);
  }, [isMobile, setlists, query]);

  // Mobile: Drawer-based searchable selector
  if (isMobile) {
    const selectedName = value
      ? setlists.find((s) => s.id === value)?.name
      : undefined;
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setQuery("");
        }}
        shouldScaleBackground={false}
      >
        <DrawerTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            className={triggerClasses}
          >
            <SearchIcon
              className="h-3.5 w-3.5 shrink-0 text-fg-dim"
              strokeWidth={1.75}
            />
            <span
              className={cn(
                "flex-1 truncate text-left",
                !selectedName && "text-fg-dim"
              )}
            >
              {selectedName || "Search setlists"}
            </span>
          </button>
        </DrawerTrigger>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Select setlist</DrawerTitle>
          </DrawerHeader>
          <div className="p-4 pt-0 space-y-3">
            <Input
              placeholder="Search by name or date..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
            />
            <div className="h-[50dvh] overflow-y-auto -mx-1 pr-1">
              {mobileResults.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  No results found.
                </div>
              ) : (
                <div className="space-y-1">
                  {mobileResults.map((setlist) => (
                    <button
                      key={setlist.id}
                      onClick={() => {
                        inputRef.current?.blur();
                        setValue(setlist.id);
                        setOpen(false);
                        setQuery("");
                        navigate({ to: "/setlist/$id", params: { id: setlist.id } });
                      }}
                      className="w-full text-left rounded-md px-3 py-2 outline-hidden transition hover:bg-accent focus:bg-accent"
                    >
                      <div className="flex flex-col">
                        <span className="font-medium">{setlist.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(setlist.date), "MMM d, yyyy")}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  // Desktop: Popover + Command with robust dialog-safe interactions
  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          className={triggerClasses}
        >
          <SearchIcon
            className="h-3.5 w-3.5 shrink-0 text-fg-dim"
            strokeWidth={1.75}
          />
          <span
            className={cn(
              "flex-1 truncate text-left",
              !value && "text-fg-dim"
            )}
          >
            {value
              ? setlists.find((setlist) => setlist.id === value)?.name
              : "Search setlists"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-60 p-0 z-100 pointer-events-auto"
        align="end"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.stopPropagation()}
      >
        <Command>
          <CommandInput placeholder="Search by name or date..." autoFocus />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup>
              {setlists.map((setlist) => (
                <CommandItem
                  key={setlist.id}
                  value={`${setlist.name} ${format(
                    new Date(setlist.date),
                    "MMM d, yyyy"
                  )}`}
                  onSelect={() => {
                    setValue(setlist.id);
                    setOpen(false);
                    navigate({ to: "/setlist/$id", params: { id: setlist.id } });
                  }}
                >
                  <div className="flex flex-col">
                    <span className="font-medium">{setlist.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(setlist.date), "MMM d, yyyy")}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
