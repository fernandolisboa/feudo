"use client";

import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible";
import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

function Collapsible(props: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;
}

function CollapsibleTrigger({ className, children, ...props }: CollapsiblePrimitive.Trigger.Props) {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="collapsible-trigger"
      className={cn(
        "group focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1 self-start rounded-sm outline-none focus-visible:ring-3 md:min-h-9",
        className,
      )}
      {...props}
    >
      <ChevronRight
        aria-hidden
        className="size-3.5 transition-transform group-data-[panel-open]:rotate-90 motion-reduce:transition-none"
      />
      {children}
    </CollapsiblePrimitive.Trigger>
  );
}

function CollapsibleContent(props: CollapsiblePrimitive.Panel.Props) {
  return <CollapsiblePrimitive.Panel data-slot="collapsible-content" {...props} />;
}

export { Collapsible, CollapsibleContent, CollapsibleTrigger };
