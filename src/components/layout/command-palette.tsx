import * as React from "react";
import { useNavigate } from "react-router-dom";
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
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useGetSetlistsByOrganization } from "@/api/setlists/list";
import { useSongs } from "@/hooks/use-songs";
import { format } from "date-fns";

/**
 * App-wide command palette. Trigger: ⌘K (Mac) or Ctrl+K. Listed shortcuts
 * fire inside the palette only. Quick-jump to any setlist or song, plus
 * top-level nav and creation actions.
 *
 * Creation actions dispatch a custom event the host page can listen for
 * to open its drawer in context. Pages can listen via:
 *   window.addEventListener("app:new-setlist", () => setOpen(true));
 */
export function CommandPalette() {
  const [open, setOpen] = React.useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: setlists = [] } = useGetSetlistsByOrganization(
    user?.organizationId
  );
  const { songs } = useSongs();

  React.useEffect(() => {
    const handleKeyDown = (eventArgs: KeyboardEvent) => {
      if (eventArgs.key === "k" && (eventArgs.metaKey || eventArgs.ctrlKey)) {
        eventArgs.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const dispatch = (eventName: string) => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent(eventName));
  };

  // Limit lists in palette for fast scan; rely on filter for the rest.
  const setlistEntries = setlists.slice(0, 30);
  const songEntries = songs.slice(0, 50);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Search setlists, songs, or jump to a page" />
      <CommandList>
        <CommandEmpty>No matches.</CommandEmpty>

        <CommandGroup heading="Quick actions">
          <CommandItem
            onSelect={() => dispatch("app:new-setlist")}
            keywords={["create", "new", "setlist"]}
          >
            <PlusIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            New setlist
          </CommandItem>
          <CommandItem
            onSelect={() => dispatch("app:new-song")}
            keywords={["create", "new", "song", "add"]}
          >
            <PlusIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            New song
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigate">
          <CommandItem onSelect={() => go("/")} keywords={["dashboard", "home"]}>
            <HomeIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            Home
          </CommandItem>
          <CommandItem
            onSelect={() => go("/setlists")}
            keywords={["setlists", "services"]}
          >
            <ListMusicIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            Setlists
          </CommandItem>
          <CommandItem
            onSelect={() => go("/songs")}
            keywords={["songs", "library"]}
          >
            <MusicIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            Songs
          </CommandItem>
          <CommandItem
            onSelect={() => go("/settings")}
            keywords={["settings", "preferences", "team"]}
          >
            <SettingsIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            Settings
          </CommandItem>
        </CommandGroup>

        {setlistEntries.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Setlists">
              {setlistEntries.map((setlist) => (
                <CommandItem
                  key={setlist.id}
                  value={`${setlist.name} ${format(
                    new Date(setlist.date),
                    "EEE MMM d yyyy"
                  )}`}
                  onSelect={() => go(`/setlist/${setlist.id}`)}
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
                  value={`${song.title} ${song.artist || ""}`}
                  onSelect={() => go(`/song/${song.id}`)}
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
