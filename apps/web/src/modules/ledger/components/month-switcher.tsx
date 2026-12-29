import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { YearMonth } from "@feudo/core";

import { Button } from "@/ui/button";

import { t } from "../strings";
import { MonthPicker } from "./month-picker";

export function MonthSwitcher({
  month,
  monthLabel,
  latestMonth,
  earliestMonth = null,
  monthHref,
  previousHref,
  nextHref,
  tourTarget,
}: {
  month: YearMonth;
  monthLabel: string;
  latestMonth: YearMonth;
  earliestMonth?: YearMonth | null;
  monthHref: string;
  previousHref: string | null;
  nextHref: string | null;
  tourTarget?: string;
}) {
  return (
    <div className="flex min-w-0 items-center md:shrink-0 md:gap-1" data-tour={tourTarget}>
      {previousHref ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.monthSwitcher.previous}
          render={<Link href={previousHref} />}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
      ) : (
        <Button variant="ghost" size="icon" aria-label={t.monthSwitcher.previous} disabled>
          <ChevronLeft aria-hidden="true" />
        </Button>
      )}
      <MonthPicker
        month={month}
        monthLabel={monthLabel}
        latestMonth={latestMonth}
        earliestMonth={earliestMonth}
        monthHref={monthHref}
      />
      {nextHref ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.monthSwitcher.next}
          render={<Link href={nextHref} />}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      ) : (
        <Button variant="ghost" size="icon" aria-label={t.monthSwitcher.next} disabled>
          <ChevronRight aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
