import Link from "next/link";

import { Button } from "@/ui/button";
import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { StatTile } from "@/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/table";
import { Announcements } from "@/ui/toast";

import { interpolate } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import type { ReservePageProps } from "../page-props";
import { t } from "../strings";
import { PlacementRanking } from "./placement-ranking";
import { ReserveCoverage } from "./reserve-coverage";
import { ReserveMultipleSelect } from "./reserve-multiple-select";
import { ReserveNoticePanel } from "./reserve-notice-panel";
import { ReservePositionsTable } from "./reserve-positions-table";

const HEAD_CLASS = "text-muted-foreground text-[11px] tracking-wide uppercase";

function ReserveMultipleActions({
  householdId,
  multiple,
  canManage,
}: {
  householdId: string;
  multiple: number;
  canManage: boolean;
}) {
  if (!canManage) {
    return (
      <span className="text-[14px] tabular-nums">
        <span className="text-muted-foreground text-[13px]">{t.multipleSelect.label}: </span>
        {interpolate(t.multipleSelect.option, "{multiple}", String(multiple))}
      </span>
    );
  }
  return <ReserveMultipleSelect householdId={householdId} multiple={multiple} />;
}

function MonthlyFixedCostTable({ rows }: { rows: ReservePageProps["monthlyFixedCosts"] }) {
  return (
    <section>
      <SectionHeader title={t.monthlyTable.title} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className={HEAD_CLASS}>{t.monthlyTable.month}</TableHead>
            <TableHead className={`${HEAD_CLASS} text-right`}>{t.monthlyTable.amount}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.monthLabel} className="h-[var(--density-row)]">
              <TableCell>{row.monthLabel}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.amountLabel ?? (
                  <span className="text-muted-foreground">{t.monthlyTable.gap}</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

export function ReserveView({
  householdId,
  monthLabel,
  multiple,
  canManage,
  hasAccounts,
  hasHistory,
  headline,
  awaitingSinceLabel,
  tiles,
  coverage,
  monthlyFixedCosts,
  notice,
  positions,
  ranking,
  institutionOptions,
}: ReservePageProps) {
  return (
    <Announcements key={householdId}>
      <PageHeader
        overline={`${t.overline} · ${monthLabel}`}
        title={headline}
        actions={
          <ReserveMultipleActions
            householdId={householdId}
            multiple={multiple}
            canManage={canManage}
          />
        }
      />

      {notice ? <ReserveNoticePanel id={notice.id} message={notice.message} /> : null}

      {!hasAccounts ? (
        <Button className="mt-4" render={<Link href={ROUTES.connectBank} />}>
          {t.empty.connectAction}
        </Button>
      ) : (
        <>
          {awaitingSinceLabel !== null ? (
            <p className="text-muted-foreground mb-8 text-[13px]">
              {interpolate(t.countingSince, "{date}", awaitingSinceLabel)}
            </p>
          ) : !hasHistory || !tiles ? (
            <Button className="mb-8" variant="outline" render={<Link href={ROUTES.transactions} />}>
              {t.empty.categorizeAction}
            </Button>
          ) : (
            <div className="bg-border mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-4">
              <StatTile {...tiles.target} />
              <StatTile {...tiles.averageFixedCost} />
              <StatTile {...tiles.currentReserve} />
              <StatTile {...tiles.coverage} />
            </div>
          )}
          {coverage ? <ReserveCoverage coverage={coverage} /> : null}
          {ranking ? <PlacementRanking ranking={ranking} /> : null}
          <ReservePositionsTable positions={positions} institutionOptions={institutionOptions} />
          {hasHistory && tiles ? <MonthlyFixedCostTable rows={monthlyFixedCosts} /> : null}
        </>
      )}
    </Announcements>
  );
}
