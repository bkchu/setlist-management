import * as React from "react";

import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[80px] w-full rounded-md",
        "border border-hairline bg-surface-sunken",
        "px-3 py-2 text-body text-fg touch:text-base",
        "transition-colors duration-fast ease-out-quart",
        "placeholder:text-fg-dim",
        "hover:border-hairline-strong",
        "focus-visible:outline-hidden focus-visible:border-hairline-strong",
        "focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-1 focus-visible:ring-offset-surface-base",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
