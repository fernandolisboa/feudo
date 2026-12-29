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
      <ul className="flex flex-wrap gap-x-4 sm:gap-x-1">
        {parts.map((part, index) => (
          <li key={part.href} className="relative flex">
            <Link
              href={part.href}
              aria-current={part === active ? "page" : undefined}
              data-tour={part.tourTarget}
              className={cn(
                "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex h-11 items-center justify-center text-[13px] font-medium whitespace-nowrap transition-colors before:absolute before:inset-y-0 before:left-1/2 before:w-full before:min-w-11 before:-translate-x-1/2 focus-visible:ring-[3px] focus-visible:outline-none sm:min-w-11 sm:px-4 sm:text-[14px] md:h-9",
                index === 0 && "sm:justify-start sm:pl-0",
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
