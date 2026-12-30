import type { MouseEvent } from "react";
import { Link, useLocation, useRouter, type LinkProps } from "@tanstack/react-router";
import { ChevronLeftIcon, SearchIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

interface HeaderProps {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  searchBar?: React.ReactNode;
  /** Parent page of a detail page, shown as a back link beside the title. */
  back?: LinkProps & { label: string };
  /** Home only: where the sidebar is hidden, show the logo and app name in place of the title. */
  brand?: boolean;
  className?: string;
}

/**
 * Page header. Hairline divider, no glass. Where the sidebar is hidden, Home
 * shows the brand and search, and detail pages get a back link.
 */
const Header = ({
  title,
  subtitle,
  children,
  searchBar,
  back,
  brand = false,
  className,
}: HeaderProps) => {
  const router = useRouter();
  const isOpenedFromList = useLocation({
    select: (location) => Boolean(location.state.fromList),
  });

  // One step back returns to the same search and place in the list; the plain link would open the list at the top.
  const handleBack = (eventArgs: MouseEvent) => {
    const opensNewTab = eventArgs.metaKey || eventArgs.ctrlKey || eventArgs.shiftKey;

    if (!isOpenedFromList || opensNewTab) {
      return;
    }

    eventArgs.preventDefault();
    router.history.back();
  };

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
        "relative z-20 flex min-h-14 touch:min-h-16 py-1.5 w-full items-center justify-between gap-2 sm:gap-4",
        "border-b border-hairline bg-surface-base",
        "px-4 sm:px-6",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {back ? (
          <Link
            {...back}
            onClick={handleBack}
            aria-label={`Back to ${back.label}`}
            className="-ml-2 inline-flex h-8 w-8 touch:h-11 touch:w-11 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-fast ease-out-quart hover:text-fg"
          >
            <ChevronLeftIcon className="h-4 w-4 touch:h-5 touch:w-5" strokeWidth={1.75} />
          </Link>
        ) : null}

        {brand ? (
          <div className="flex items-center gap-2 md:hidden">
            <SundaySetlistLogo size={28} className="shrink-0" />
            <span className="text-title text-fg">The Sunday Setlist</span>
          </div>
        ) : null}

        <div
          className={cn(
            "min-w-0 flex-col justify-center",
            brand ? "hidden md:flex" : "flex"
          )}
        >
          <h1 className="line-clamp-2 wrap-break-word text-headline text-fg">{title}</h1>
          {subtitle ? (
            <p className="truncate text-label text-fg-muted">{subtitle}</p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-1.5">
        {searchBar ? (
          <div className="hidden w-full max-w-xs md:block">{searchBar}</div>
        ) : null}

        {brand ? (
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={openCommandPalette}
            aria-label="Search"
          >
            <SearchIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        ) : null}

        {children ? (
          <div className="flex items-center gap-1.5">{children}</div>
        ) : null}
      </div>
    </header>
  );
};

export { Header };
