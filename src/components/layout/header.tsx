import { LogOutIcon, SearchIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/use-auth";

interface HeaderProps {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  searchBar?: React.ReactNode;
  className?: string;
}

/**
 * Page header. Hairline divider, no glass. On mobile (sidebar hidden) adds
 * search + account-menu triggers so users can reach the palette and logout
 * without the sidebar.
 */
const Header = ({
  title,
  subtitle,
  children,
  searchBar,
  className,
}: HeaderProps) => {
  const { user, logout } = useAuth();
  const initial = user?.name?.charAt(0).toUpperCase() || "U";

  const openCommandPalette = () => {
    // Re-fire the same shortcut the palette listens for
    const eventArgs = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      bubbles: true,
    });
    document.dispatchEvent(eventArgs);
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-14 w-full items-center justify-between gap-2 sm:gap-4",
        "border-b border-hairline bg-surface-base",
        "px-4 sm:px-6",
        className
      )}
    >
      <div className="flex min-w-0 flex-col justify-center">
        <h1 className="truncate text-headline text-fg">{title}</h1>
        {subtitle ? (
          <p className="truncate text-label text-fg-muted">{subtitle}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-1.5">
        {searchBar ? (
          <div className="hidden w-full max-w-xs md:block">{searchBar}</div>
        ) : null}

        {children ? (
          <div className="flex items-center gap-1.5">{children}</div>
        ) : null}

        {/* Mobile-only triggers: search palette + account menu.
            Sidebar handles these on md+. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={openCommandPalette}
              aria-label="Search"
            >
              <SearchIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Search (⌘K)</TooltipContent>
        </Tooltip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className="md:hidden inline-flex h-7 w-7 touch:h-11 touch:w-11 touch:text-body shrink-0 items-center justify-center rounded-full bg-surface-elevated text-fg-muted text-label transition-colors duration-fast ease-out-quart hover:text-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base"
            >
              {initial}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="w-56">
            <DropdownMenuLabel>
              <div className="flex flex-col gap-0.5">
                <span className="text-body text-fg truncate">
                  {user?.name || "User"}
                </span>
                <span className="text-label text-fg-dim truncate normal-case tracking-normal">
                  {user?.email || ""}
                </span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={logout} className="cursor-pointer">
              <LogOutIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Log out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
};

export { Header };
