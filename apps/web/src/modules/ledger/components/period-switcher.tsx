import Link from "next/link";

import { Button } from "@/ui/button";

import { t } from "../strings";

export function PeriodSwitcher({
  periodLabel,
  viewByMonthHref,
  tourTarget,
}: {
  periodLabel: string;
  viewByMonthHref: string;
  tourTarget?: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3" data-tour={tourTarget}>
      <span className="font-heading text-[15px] whitespace-nowrap tabular-nums">{periodLabel}</span>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2.5"
        render={<Link href={viewByMonthHref} />}
      >
        {t.period.viewByMonth}
      </Button>
    </div>
  );
}
