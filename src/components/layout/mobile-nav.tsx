import { Home, ListMusic, Music, Settings } from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { isNavItemActive } from "@/lib/nav-match";

const NAV_ITEMS = [
  { name: "Home", href: "/", matchPrefixes: ["/"], icon: Home },
  {
    name: "Setlists",
    href: "/setlists",
    matchPrefixes: ["/setlists", "/setlist"],
    icon: ListMusic,
  },
  {
    name: "Songs",
    href: "/songs",
    matchPrefixes: ["/songs", "/song"],
    icon: Music,
  },
  {
    name: "Settings",
    href: "/settings",
    matchPrefixes: ["/settings"],
    icon: Settings,
  },
] as const;

/**
 * Mobile bottom nav. Quiet hairline bar with active item marked by
 * the 1px accent edge + foreground color. No gradient, no glass.
 */
export function MobileNav() {
  const pathname = useLocation({ select: (location) => location.pathname });

  return (
    <nav className="border-t border-hairline bg-surface-sunken">
      <div className="flex items-stretch justify-around">
        {NAV_ITEMS.map((item) => {
          const isActive = isNavItemActive(pathname, item.matchPrefixes);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              to={item.href}
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center gap-1 py-2.5",
                "transition-colors duration-fast ease-out-quart",
                isActive
                  ? "text-fg"
                  : "text-fg-dim hover:text-fg-muted"
              )}
            >
              {isActive ? (
                <span
                  aria-hidden
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-px w-8 bg-honey"
                />
              ) : null}
              <Icon
                className="h-4 w-4 touch:h-5 touch:w-5"
                strokeWidth={isActive ? 2 : 1.75}
              />
              <span className="text-label leading-none">{item.name}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
