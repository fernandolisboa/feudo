"use client";

import type { ReactNode } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
import { cn } from "@/lib/utils";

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
  return (
    <Collapsible className="flex flex-col">
      <CollapsibleTrigger className="text-brand text-[13px] md:hidden">
        {label}
        {subject ? <span className="sr-only">: {subject}</span> : null}
      </CollapsibleTrigger>
      {/* Base UI sets `hidden` on a closed panel, which would also hide the
          content on wider screens, where there is no button to open it. */}
      <CollapsibleContent
        keepMounted
        hidden={false}
        className={cn("max-md:data-closed:hidden", className)}
      >
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
