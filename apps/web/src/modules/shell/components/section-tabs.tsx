"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { activePartOf, SECTIONS, type SectionId } from "../sections";

export function SectionTabs({
  section,
  suffixes,
}: {
  section: SectionId;
  suffixes?: Readonly<Partial<Record<string, ReactNode>>>;
}) {
  const pathname = usePathname();
  const { label, parts } = SECTIONS[section];
  const active = activePartOf(parts, pathname);

  return (
    <nav aria-label={label} className="border-border mb-6 border-b">
      <ul className="flex flex-wrap sm:gap-1">
        {parts.map((part, index) => (
          <li key={part.href} className="flex">
            <Link
              href={part.href}
              aria-current={part === active ? "page" : undefined}
              data-tour={part.tourTarget}
              className={cn(
                "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 relative inline-flex h-11 min-w-11 items-center justify-center px-1 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:outline-none sm:px-4 sm:text-[14px] md:h-9",
                index === 0 && "justify-start pl-0 sm:pl-0",
                part === active &&
                  "text-foreground after:bg-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5",
              )}
            >
              {part.label}
              {suffixes?.[part.href]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
