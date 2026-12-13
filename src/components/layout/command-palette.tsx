import * as React from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  HomeIcon,
  ListMusicIcon,
  MusicIcon,
  SettingsIcon,
  PlusIcon,
  SearchIcon,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useGetSetlistsByOrganization } from "@/api/setlists/list";
import { useSongs } from "@/hooks/use-songs";
import { filterPaletteEntries } from "@/lib/palette-filter";
import type { StaticRoutePath } from "@/lib/route-paths";
import { format } from "date-fns";

interface PaletteAction {
  label: string;
  path: StaticRoutePath;
  keywords: string[];
  icon: LucideIcon;
  openNew?: boolean;
}

const QUICK_ACTIONS: PaletteAction[] = [
  {
    label: "New setlist",
    path: "/setlists",
    keywords: ["create", "new", "setlist"],
    icon: PlusIcon,
    openNew: true,
  },
  {
    label: "New song",
    path: "/songs",
    keywords: ["create", "new", "song", "add"],
    icon: PlusIcon,
    openNew: true,
  },
];

const NAVIGATION_ACTIONS: PaletteAction[] = [
  { label: "Home", path: "/", keywords: ["dashboard", "home"], icon: HomeIcon },
  {
    label: "Setlists",
    path: "/setlists",
    keywords: ["setlists", "services"],
    icon: ListMusicIcon,
  },
  {
    label: "Songs",
    path: "/songs",
    keywords: ["songs", "library"],
    icon: MusicIcon,
  },
  {
    label: "Settings",
    path: "/settings",
    keywords: ["settings", "preferences", "team"],
    icon: SettingsIcon,
  },
];

const MAX_SETLIST_RESULTS = 30;
const MAX_SONG_RESULTS = 50;

const getActionSearchText = (action: PaletteAction) => [
  action.label,
  ...action.keywords,
];

/**
 * App-wide command palette. Trigger: ⌘K (Mac) or Ctrl+K. Listed shortcuts
 * fire inside the palette only. Quick-jump to any setlist or song, plus
 * top-level nav and creation actions.
 *
 * Creation actions navigate to the owning list route with `{ openNew: true }`
 * router state; the list opens its form when it sees that state.
 */
function CommandPalette() {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const { user } = useAuth();
  const { data: setlists = [] } = useGetSetlistsByOrganization(
    user?.organizationId
  );
  const { songs } = useSongs();

  React.useEffect(() => {
    const handleKeyDown = (eventArgs: KeyboardEvent) => {
      // With Caps Lock on, the browser reports "K".
      const isShortcutKey = eventArgs.key.toLowerCase() === "k";

      if (isShortcutKey && (eventArgs.metaKey || eventArgs.ctrlKey)) {
        eventArgs.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);

    if (!nextOpen) {
      setQuery("");
    }
  };

  const go = (to: "/setlist/$id" | "/song/$id", id: string) => {
    handleOpenChange(false);
    navigate({ to, params: { id } });
  };

  const runAction = (action: PaletteAction) => {
    handleOpenChange(false);

    if (!action.openNew) {
      navigate({ to: action.path });
      return;
    }

    navigate({
      to: action.path,
      state: { openNew: true },
      replace: pathname === action.path,
    });
  };

  const quickActions = React.useMemo(
    () =>
      filterPaletteEntries(QUICK_ACTIONS, {
        query,
        getSearchText: getActionSearchText,
      }),
    [query]
  );

  const navigationActions = React.useMemo(
    () =>
      filterPaletteEntries(NAVIGATION_ACTIONS, {
        query,
        getSearchText: getActionSearchText,
      }),
    [query]
  );

  const setlistEntries = React.useMemo(
    () =>
      filterPaletteEntries(setlists, {
        query,
        getSearchText: (setlist) =>
          `${setlist.name} ${format(new Date(setlist.date), "EEE MMM d yyyy")}`,
        limit: MAX_SETLIST_RESULTS,
      }),
    [setlists, query]
  );

  const songEntries = React.useMemo(
    () =>
      filterPaletteEntries(songs, {
        query,
        getSearchText: (song) => `${song.title} ${song.artist || ""}`,
        limit: MAX_SONG_RESULTS,
      }),
    [songs, query]
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      shouldFilter={false}
    >
      <CommandInput
        placeholder="Search setlists, songs, or jump to a page"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No matches.</CommandEmpty>

        {quickActions.length > 0 ? (
          <CommandGroup heading="Quick actions">
            {quickActions.map((action) => (
              <CommandItem
                key={action.label}
                value={`action-${action.label}`}
                onSelect={() => runAction(action)}
              >
                <action.icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                {action.label}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {navigationActions.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Navigate">
              {navigationActions.map((action) => (
                <CommandItem
                  key={action.label}
                  value={`navigate-${action.label}`}
                  onSelect={() => runAction(action)}
                >
                  <action.icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {action.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}

        {setlistEntries.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Setlists">
              {setlistEntries.map((setlist) => (
                <CommandItem
                  key={setlist.id}
                  value={`setlist-${setlist.id}`}
                  onSelect={() => go("/setlist/$id", setlist.id)}
                >
                  <SearchIcon
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                  />
                  <span className="flex-1 truncate">{setlist.name}</span>
                  <span className="font-mono text-label text-fg-dim">
                    {format(new Date(setlist.date), "MMM d")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}

        {songEntries.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Songs">
              {songEntries.map((song) => (
                <CommandItem
                  key={song.id}
                  value={`song-${song.id}`}
                  onSelect={() => go("/song/$id", song.id)}
                >
                  <MusicIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="flex-1 truncate">{song.title}</span>
                  {song.artist ? (
                    <span className="text-label text-fg-dim truncate">
                      {song.artist}
                    </span>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}

export { CommandPalette };
