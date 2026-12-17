import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center tap-target",
      "rounded-full border border-hairline",
      "transition-colors duration-fast ease-out-quart",
      "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base",
      "disabled:cursor-not-allowed disabled:opacity-40",
      "data-[state=checked]:bg-honey data-[state=checked]:border-honey",
      "data-[state=unchecked]:bg-surface-sunken",
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block h-3.5 w-3.5 rounded-full",
        "bg-fg ring-0 transition-transform duration-fast ease-out-quart",
        "data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-fg-on-accent",
        "data-[state=unchecked]:translate-x-0.5 data-[state=unchecked]:bg-fg-muted"
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
