"use client";

import { useId, useState, type ReactNode } from "react";

import { Collapsible, CollapsibleTrigger } from "@/ui/collapsible";
import { cn } from "@/lib/utils";

// Collapsed only under the phone breakpoint; wider screens show the content
// with no control. The content stays mounted, so CSS alone decides.
export function PhoneDisclosure({
  label,
  subject,
  className,
  children,
}: {
  label: string;
  subject?: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col md:hidden">
        <CollapsibleTrigger aria-controls={id} className="text-brand text-[13px]">
          {label}
          {subject ? <span className="sr-only">: {subject}</span> : null}
        </CollapsibleTrigger>
      </Collapsible>
      <div id={id} className={cn(className, !open && "max-md:hidden")}>
        {children}
      </div>
    </>
  );
}
