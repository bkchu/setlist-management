import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
    "rounded-md font-semibold",
    "transition-colors duration-fast ease-out-quart",
    "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base",
    "disabled:pointer-events-none disabled:opacity-40",
    "touch:[&_svg]:h-[18px] touch:[&_svg]:w-[18px]",
  ].join(" "),
  {
    variants: {
      variant: {
        // Primary: honey accent, dark text. The one-per-page CTA.
        default:
          "bg-honey text-fg-on-accent hover:bg-honey-muted active:bg-honey-muted",
        // Destructive: text-only red, transparent surface. Earned color.
        destructive:
          "bg-transparent text-coral hover:bg-coral/10 active:bg-coral/15",
        // Outline: hairline border, transparent. Secondary actions.
        outline:
          "border border-hairline bg-transparent text-fg hover:bg-surface-elevated hover:border-hairline-strong active:bg-surface-elevated",
        // Secondary: subtle filled. Tertiary actions.
        secondary:
          "bg-surface-elevated text-fg hover:bg-surface-elevated/80 border border-hairline",
        // Ghost: no chrome at rest. Toolbar / row actions.
        ghost:
          "bg-transparent text-fg-muted hover:bg-surface-elevated hover:text-fg active:bg-surface-elevated active:text-fg",
        // Link: type-only.
        link: "text-honey underline-offset-4 hover:underline",
      },
      size: {
        // 32px h, 8/14 padding — the system default.
        default: "h-8 px-3.5 text-title touch:h-11 touch:px-4",
        sm: "h-7 px-2.5 text-label touch:h-11 touch:px-3.5 touch:text-body",
        lg: "h-10 px-5 text-title touch:h-12",
        icon: "h-8 w-8 touch:h-11 touch:w-11 touch:[&_svg]:h-5 touch:[&_svg]:w-5",
        "icon-sm":
          "h-7 w-7 touch:h-11 touch:w-11 touch:[&_svg]:h-5 touch:[&_svg]:w-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
