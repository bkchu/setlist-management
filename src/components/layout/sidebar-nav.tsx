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
  className?: string;
}

/**
 * Sidebar nav per DESIGN.md sidebar-item spec:
 *   default text=fg-muted, hover bg=surface-elevated text=fg,
 *   active bg=surface-elevated text=fg + 1px accent left edge.
 */
export function SidebarNav({ items, className }: SidebarNavProps) {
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
            className={cn(
              "group relative inline-flex items-center gap-2 px-2.5 h-8 rounded-md touch:h-11 touch:gap-3",
              "text-title transition-colors duration-fast ease-out-quart",
              isActive
                ? "bg-surface-elevated text-fg"
                : "text-fg-muted hover:bg-surface-elevated hover:text-fg"
            )}
          >
            {isActive && (
              <span
                aria-hidden
                className="absolute left-0 top-1.5 bottom-1.5 w-px bg-honey"
              />
            )}
            <Icon
              className={cn(
                "h-3.5 w-3.5 shrink-0 touch:h-5 touch:w-5",
                isActive ? "text-fg" : "text-fg-dim group-hover:text-fg-muted"
              )}
              strokeWidth={1.75}
            />
            <span className="truncate">{item.title}</span>
          </Link>
        );
      })}
    </nav>
  );
}
