import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Badges are notation, not tags. Per DESIGN.md: hairline border, no fill,
 * mono type for data values (song keys, time signatures).
 */
const badgeVariants = cva(
  [
    "inline-flex items-center gap-1",
    "rounded-sm border px-1.5 py-0.5",
    "text-label leading-none whitespace-nowrap",
    "transition-colors duration-fast ease-out-quart",
    "focus:outline-hidden focus-visible:ring-1 focus-visible:ring-honey",
  ].join(" "),
  {
    variants: {
      variant: {
        // Default: hairline border, mono. The notation chip.
        default: "border-hairline bg-transparent text-fg font-mono",
        // Status, neutral text.
        secondary: "border-hairline bg-transparent text-fg-muted",
        // Destructive: coral text, transparent.
        destructive: "border-coral/40 bg-transparent text-coral",
        // Outline (legacy alias)
        outline: "border-hairline bg-transparent text-fg-muted",
        // Active marker — accent text on a slightly elevated surface.
        active: "border-honey/40 bg-honey-soft text-honey",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
