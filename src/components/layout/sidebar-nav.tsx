import { cn } from "@/lib/utils";
import { isNavItemActive } from "@/lib/nav-match";
import { DivideIcon as LucideIcon } from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import type { StaticRoutePath } from "@/lib/route-paths";

interface SidebarNavProps {
  items: ReadonlyArray<{
    href: StaticRoutePath;
    matchPrefixes: readonly string[];
    title: string;
    icon: typeof LucideIcon;
  }>;
  onNavigate?: () => void;
  className?: string;
}

const SIDEBAR_ROW =
  "group relative flex h-11 w-full items-center rounded-md text-title transition-colors duration-fast ease-out-quart focus-visible:outline-hidden lg:h-8 lg:touch:h-11";
const SIDEBAR_ICON_CELL =
  "relative flex h-full w-14 shrink-0 items-center justify-center lg:w-9 lg:touch:w-11";
const SIDEBAR_ICON =
  "h-5 w-5 shrink-0 lg:h-3.5 lg:w-3.5 lg:touch:h-5 lg:touch:w-5";
const SIDEBAR_FILL =
  "sidebar-fill absolute inset-y-0 left-0 rounded-md border border-transparent group-focus-visible:ring-1 group-focus-visible:ring-honey";
const SIDEBAR_FILL_ON_PRESS =
  "group-active:bg-surface-elevated mouse:group-hover:bg-surface-elevated";

/** Sidebar links per the DESIGN.md sidebar-item spec, with the highlight drawn by `.sidebar-fill` so it fits the narrow rail. */
function SidebarNav({ items, onNavigate, className }: SidebarNavProps) {
  const pathname = useLocation({ select: (location) => location.pathname });

  return (
    <nav className={cn("flex flex-col gap-0.5", className)}>
      {items.map((item) => {
        const isActive = isNavItemActive(pathname, item.matchPrefixes);
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            to={item.href}
            aria-label={item.title}
            onClick={onNavigate}
            className={cn(
              SIDEBAR_ROW,
              isActive ? "text-fg" : "text-fg-muted mouse:hover:text-fg"
            )}
          >
            <span
              aria-hidden
              className={cn(
                SIDEBAR_FILL,
                isActive ? "bg-surface-elevated" : SIDEBAR_FILL_ON_PRESS
              )}
            />
            {isActive ? (
              <span
                aria-hidden
                className="absolute bottom-1.5 left-0 top-1.5 w-px bg-honey"
              />
            ) : null}
            <span className={SIDEBAR_ICON_CELL}>
              <Icon className={SIDEBAR_ICON} strokeWidth={1.75} />
            </span>
            <span className="sidebar-label relative truncate">{item.title}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export {
  SIDEBAR_FILL,
  SIDEBAR_FILL_ON_PRESS,
  SIDEBAR_ICON,
  SIDEBAR_ICON_CELL,
  SIDEBAR_ROW,
  SidebarNav,
};
