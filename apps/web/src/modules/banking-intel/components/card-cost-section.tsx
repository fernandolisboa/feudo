import Link from "next/link";

import { Badge } from "@/ui/badge";
import { SectionHeader } from "@/ui/section-header";
import { StatTile } from "@/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/table";

import type { CardCostRow, CardCostView } from "../card-cost-view";
import { t } from "../strings";
import { PhoneDisclosure } from "./phone-disclosure";
import { WaiverList } from "./waiver-list";

const HEAD_CLASS = "text-muted-foreground text-[11px] tracking-wide uppercase";

function CostRow({ row }: { row: CardCostRow }) {
  return (
    <TableRow className="h-[var(--density-row)]">
      <TableCell card="title">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={row.href}
            className="decoration-border hover:text-brand underline underline-offset-4 hover:decoration-current"
          >
            {row.name}
          </Link>
          {row.inUse ? <Badge variant="secondary">{t.candidates.inUse}</Badge> : null}
        </div>
      </TableCell>
      <TableCell label={t.cardCost.table.card} className="whitespace-normal">
        {row.cardName}
        {row.cardNote ? (
          <span className="text-muted-foreground clear-both block text-left text-[12px] md:max-w-[34ch]">
            {row.cardNote}
          </span>
        ) : null}
      </TableCell>
      <TableCell label={t.cardCost.table.waivers} className="whitespace-normal">
        {row.waivers.length > 0 ? (
          <div className="clear-both text-left">
            <WaiverList waivers={row.waivers} />
          </div>
        ) : (
          t.cardCost.unknown
        )}
      </TableCell>
      <TableCell label={t.cardCost.table.package} className="tabular-nums">
        {row.packageLabel}
      </TableCell>
      <TableCell card="aside" className="text-right tabular-nums">
        <div className="flex flex-col items-end">
          <span className="font-heading text-[15px]">{row.costLabel}</span>
          {row.fullFeeLabel ? (
            <span className="text-muted-foreground text-[12px]">{row.fullFeeLabel}</span>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}

function CostNote() {
  return <p className="text-muted-foreground mt-3 max-w-[68ch] text-[12px]">{t.cardCost.note}</p>;
}

export function CardCostSection({ spendTile, savingsTile, rows }: CardCostView) {
  return (
    <section className="mb-8" aria-label={t.cardCost.title}>
      <SectionHeader title={t.cardCost.title} />
      <div className="bg-border mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border">
        <StatTile {...spendTile} />
        <StatTile {...savingsTile} />
      </div>
      {rows.length > 0 ? (
        <PhoneDisclosure label={t.cardCost.details}>
          <Table stackOnNarrow>
            <TableHeader>
              <TableRow>
                <TableHead className={HEAD_CLASS}>{t.cardCost.table.bank}</TableHead>
                <TableHead className={HEAD_CLASS}>{t.cardCost.table.card}</TableHead>
                <TableHead className={HEAD_CLASS}>{t.cardCost.table.waivers}</TableHead>
                <TableHead className={HEAD_CLASS}>{t.cardCost.table.package}</TableHead>
                <TableHead className={`${HEAD_CLASS} text-right`}>
                  {t.cardCost.table.cost}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <CostRow key={row.institutionId} row={row} />
              ))}
            </TableBody>
          </Table>
          <CostNote />
        </PhoneDisclosure>
      ) : (
        <CostNote />
      )}
    </section>
  );
}
