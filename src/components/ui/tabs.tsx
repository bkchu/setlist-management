import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

/**
 * Tabs render as a hairline-underline row, not a pill bar.
 * Active tab gets foreground color + 1px accent underline.
 */
const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex items-center gap-4 border-b border-hairline",
      className
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "relative inline-flex items-center whitespace-nowrap pb-2 pt-1 touch:min-h-11",
      "text-title text-fg-muted",
      "transition-colors duration-fast ease-out-quart",
      "hover:text-fg",
      "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base",
      "disabled:pointer-events-none disabled:opacity-40",
      "data-[state=active]:text-fg",
      "data-[state=active]:after:content-[''] data-[state=active]:after:absolute",
      "data-[state=active]:after:-bottom-px data-[state=active]:after:left-0 data-[state=active]:after:right-0",
      "data-[state=active]:after:h-px data-[state=active]:after:bg-honey",
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-4 focus-visible:outline-hidden",
      className
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
