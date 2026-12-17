import {
  HomeIcon,
  ListMusicIcon,
  LogOutIcon,
  MusicIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SearchIcon,
  SettingsIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  SIDEBAR_FILL,
  SIDEBAR_FILL_ON_PRESS,
  SIDEBAR_ICON,
  SIDEBAR_ICON_CELL,
  SIDEBAR_ROW,
  SidebarNav,
} from "./sidebar-nav";
import { useAuth } from "@/hooks/use-auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";
import { cn } from "@/lib/utils";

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

/** Re-fires the shortcut the command palette listens for, so the sidebar needs no shared state with it. */
function openCommandPalette() {
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true })
  );
}

/** The app sidebar: always full from `lg`, and below that a 72px icon rail that opens over the page. */
function Sidebar() {
  const { user, logout } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const organization = user?.organizations?.find(
    (candidate) => candidate.organizationId === user?.organizationId
  );
  const ToggleIcon = isOpen ? PanelLeftCloseIcon : PanelLeftOpenIcon;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const closeOnEscape = (eventArgs: KeyboardEvent) => {
      if (eventArgs.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("keydown", closeOnEscape);

    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  return (
    <>
      {isOpen ? (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      ) : null}
      <aside
        className="sidebar-panel fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-hairline bg-surface-sunken"
        data-open={isOpen ? "" : undefined}
      >
        {isOpen ? null : (
          <span
            aria-hidden
            className="absolute inset-y-0 left-[71px] w-px bg-hairline lg:hidden"
          />
        )}
        <div className="flex h-14 items-center border-b border-hairline px-2 touch:h-16">
          <span className={SIDEBAR_ICON_CELL}>
            <SundaySetlistLogo size={28} />
          </span>
          <span className="sidebar-label truncate text-title text-fg">
            The Sunday Setlist
          </span>
        </div>

        <div className="px-2 pt-3">
          <button
            type="button"
            aria-label="Search"
            onClick={() => {
              setIsOpen(false);
              openCommandPalette();
            }}
            className={cn(SIDEBAR_ROW, "text-fg-muted mouse:hover:text-fg")}
          >
            <span
              aria-hidden
              className={cn(
                SIDEBAR_FILL,
                SIDEBAR_FILL_ON_PRESS,
                "lg:border-hairline lg:bg-surface-base",
                isOpen ? "border-hairline bg-surface-base" : ""
              )}
            />
            <span className={SIDEBAR_ICON_CELL}>
              <SearchIcon className={SIDEBAR_ICON} strokeWidth={1.75} />
            </span>
            <span className="sidebar-label relative flex-1 text-left text-body lg:text-label lg:touch:text-body">
              Search
            </span>
            <kbd className="relative hidden pr-2.5 font-mono text-label text-fg-dim lg:inline touch:hidden">
              ⌘K
            </kbd>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-3">
          <SidebarNav items={NAV_ITEMS} onNavigate={() => setIsOpen(false)} />
        </div>

        <div className="px-2 pb-2 lg:hidden">
          <button
            type="button"
            aria-label={isOpen ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={isOpen}
            onClick={() => setIsOpen((wasOpen) => !wasOpen)}
            className={cn(SIDEBAR_ROW, "text-fg-muted mouse:hover:text-fg")}
          >
            <span
              aria-hidden
              className={cn(SIDEBAR_FILL, SIDEBAR_FILL_ON_PRESS)}
            />
            <span className={SIDEBAR_ICON_CELL}>
              <ToggleIcon className={SIDEBAR_ICON} strokeWidth={1.75} />
            </span>
            <span className="sidebar-label relative">Collapse</span>
          </button>
        </div>

        <div className="border-t border-hairline px-2 py-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="User menu"
                className={cn(SIDEBAR_ROW, "h-12 text-left lg:h-12 lg:touch:h-12")}
              >
                <span
                  aria-hidden
                  className={cn(SIDEBAR_FILL, SIDEBAR_FILL_ON_PRESS)}
                />
                <span className={SIDEBAR_ICON_CELL}>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-elevated text-label text-fg-muted">
                    {user?.name?.charAt(0).toUpperCase() || "U"}
                  </span>
                </span>
                <span className="sidebar-label relative min-w-0 flex-1 pr-2">
                  <span className="block truncate text-body text-fg">
                    {user?.name || "User"}
                  </span>
                  <span className="block truncate text-label text-fg-dim">
                    {organization?.organizationName || user?.email || ""}
                  </span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={6} className="w-56">
              <DropdownMenuLabel className="truncate normal-case tracking-normal">
                {user?.email || "Signed in"}
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={logout} className="cursor-pointer">
                <LogOutIcon className="h-3.5 w-3.5" />
                <span>Log out</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <div className="px-2 py-1.5 text-label text-fg-dim">v0.1.0</div>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}

export { Sidebar };
