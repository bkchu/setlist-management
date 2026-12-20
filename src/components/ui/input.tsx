import * as React from "react";

import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          [
            // 16px text on touch: iPhone Safari zooms the page when a focused input's text is smaller.
            "flex h-[34px] w-full rounded-md touch:h-11 touch:text-base",
            "border border-hairline bg-surface-sunken",
            "px-3 py-2 text-body text-fg",
            "transition-colors duration-fast ease-out-quart",
            "file:border-0 file:bg-transparent file:text-body file:font-medium file:text-fg",
            "placeholder:text-fg-dim",
            "hover:border-hairline-strong",
            "focus-visible:outline-hidden focus-visible:border-hairline-strong",
            "focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-1 focus-visible:ring-offset-surface-base",
            "disabled:cursor-not-allowed disabled:opacity-40",
            // Defeat autofill yellow flash
            "[&:-webkit-autofill]:[-webkit-text-fill-color:var(--fg-default)]",
            "[&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_var(--bg-sunken)]",
          ].join(" "),
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
