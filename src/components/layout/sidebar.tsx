import {
  HomeIcon,
  ListMusicIcon,
  MusicIcon,
  SettingsIcon,
  LogOutIcon,
  SearchIcon,
} from "lucide-react";
import { SidebarNav } from "./sidebar-nav";
import { useAuth } from "@/hooks/use-auth";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

const NAV_ITEMS = [
  { title: "Home", href: "/", matchPrefixes: ["/"], icon: HomeIcon },
  {
    title: "Setlists",
    href: "/setlists",
    matchPrefixes: ["/setlists", "/setlist"],
    icon: ListMusicIcon,
  },
  {
    title: "Songs",
    href: "/songs",
    matchPrefixes: ["/songs", "/song"],
    icon: MusicIcon,
  },
  {
    title: "Settings",
    href: "/settings",
    matchPrefixes: ["/settings"],
    icon: SettingsIcon,
  },
] as const;

export function Sidebar() {
  const { user, logout } = useAuth();
  const initial = user?.name?.charAt(0).toUpperCase() || "U";
  const org = user?.organizations?.find(
    (organization) => organization.organizationId === user?.organizationId
  );

  return (
    <aside className="flex h-screen w-60 flex-col border-r border-hairline bg-surface-sunken">
      {/* Brand */}
      <div className="flex items-center gap-2 h-14 px-4 border-b border-hairline">
        <SundaySetlistLogo size={28} className="shrink-0" />
        <span className="text-title text-fg">The Sunday Setlist</span>
      </div>

      {/* Org */}
      {org ? (
        <div className="px-3 py-3 border-b border-hairline">
          <div className="text-label text-fg-dim uppercase tracking-wide mb-1">
            Organization
          </div>
          <div className="text-body text-fg truncate">{org.organizationName}</div>
        </div>
      ) : null}

      {/* Command palette trigger */}
      <div className="px-2 pt-3">
        <button
          type="button"
          onClick={() => {
            // Re-fire same shortcut the palette listens for
            const eventArgs = new KeyboardEvent("keydown", {
              key: "k",
              metaKey: true,
              bubbles: true,
            });
            document.dispatchEvent(eventArgs);
          }}
          className="group flex w-full items-center gap-2 px-2.5 h-8 touch:h-11 touch:gap-3 touch:[&_svg]:h-[18px] touch:[&_svg]:w-[18px] rounded-md border border-hairline bg-surface-base text-fg-muted hover:bg-surface-elevated hover:text-fg transition-colors duration-fast ease-out-quart focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-sunken"
        >
          <SearchIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span className="flex-1 text-left text-label touch:text-body">
            Search
          </span>
          <kbd className="font-mono text-label text-fg-dim touch:hidden">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto px-2 py-3">
        <SidebarNav items={NAV_ITEMS} />
      </div>

      {/* User */}
      <div className="px-3 py-3 border-t border-hairline">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="User menu"
              className="group flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-sunken transition-colors duration-fast ease-out-quart"
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-fg-muted text-label">
                {initial}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block truncate text-body text-fg">
                  {user?.name || "User"}
                </span>
                <span className="block truncate text-label text-fg-dim">
                  {user?.email || ""}
                </span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={6} className="w-56">
            <DropdownMenuLabel>Signed in</DropdownMenuLabel>
            <DropdownMenuItem onClick={logout} className="cursor-pointer">
              <LogOutIcon className="h-3.5 w-3.5" />
              <span>Log out</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="px-2 py-1.5 text-label text-fg-dim">
              v0.1.0
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
