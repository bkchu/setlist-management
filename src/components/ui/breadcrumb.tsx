import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRightIcon, HomeIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface BreadcrumbItem {
  label: string;
  link: LinkProps;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumb({ items, className }: BreadcrumbProps) {
  return (
    <nav
      className={cn(
        "hidden md:flex items-center gap-1.5 text-label text-fg-muted touch:text-body",
        className
      )}
    >
      <Link
        to="/"
        className="inline-flex items-center justify-center text-fg-dim hover:text-fg transition-colors duration-fast ease-out-quart touch:h-11 touch:w-11 touch:-ml-3"
        aria-label="Home"
      >
        <HomeIcon
          className="h-3 w-3 touch:h-[18px] touch:w-[18px]"
          strokeWidth={1.75}
        />
      </Link>
      {items.map((item, index) => (
        <div
          key={`${index}-${item.label}`}
          className="flex items-center gap-1.5"
        >
          <ChevronRightIcon
            className="h-3 w-3 text-fg-dim"
            strokeWidth={1.75}
          />
          <Link
            {...item.link}
            className={cn(
              "inline-flex items-center hover:text-fg transition-colors duration-fast ease-out-quart touch:min-h-11 touch:px-1",
              index === items.length - 1 && "text-fg"
            )}
          >
            {item.label}
          </Link>
        </div>
      ))}
    </nav>
  );
}
