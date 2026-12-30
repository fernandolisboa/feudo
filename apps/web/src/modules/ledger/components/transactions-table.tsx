import { Link2 } from "lucide-react";

import { Badge } from "@/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { formatIsoDate } from "@/lib/format-date";

import { transactionAmountLabel } from "../amount-label";
import type { LedgerTransactionRow } from "../repository";
import type { LinkedCounterpartView } from "../page-props";
import { t } from "../strings";
import {
  CategorizeTransactionDialog,
  type CategorizableRow,
  type SubcategoryOptionGroup,
} from "./categorize-transaction-dialog";

const HEAD_CLASS = "text-muted-foreground text-[11px] tracking-wide uppercase";
function cardMetaLine(transaction: TransactionRowView): string {
  const categoryLabel = transaction.category
    ? transaction.category.label
    : t.category.uncategorized;
  return [
    formatIsoDate(transaction.date),
    categoryLabel,
    transaction.institutionName,
    transaction.accountName,
  ].join(" · ");
}

export type TransactionRowView = Pick<
  LedgerTransactionRow,
  | "id"
  | "date"
  | "description"
  | "amountCentavos"
  | "type"
  | "currency"
  | "accountName"
  | "institutionName"
> & {
  scheduled: boolean;
  category: { label: string; categoryLabel: string; sourceLabel: string } | null;
  link: LinkedCounterpartView | null;
  categorize: CategorizableRow;
};

export function TransactionsTable({
  householdId,
  transactions,
  groups,
}: {
  householdId: string;
  transactions: TransactionRowView[];
  groups: SubcategoryOptionGroup[];
}) {
  return (
    <Table stackOnNarrow>
      <TableHeader>
        <TableRow>
          <TableHead className={HEAD_CLASS}>{t.table.date}</TableHead>
          <TableHead className={HEAD_CLASS}>{t.table.description}</TableHead>
          <TableHead className={HEAD_CLASS}>{t.table.category}</TableHead>
          <TableHead className={HEAD_CLASS}>{t.table.account}</TableHead>
          <TableHead className={`${HEAD_CLASS} text-right`}>{t.table.amount}</TableHead>
          <TableHead>
            <span className="sr-only">{t.categorize.action}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {transactions.map((transaction, index) => (
          <TableRow key={transaction.id} className="h-[var(--density-row)]">
            <TableCell
              card="hidden"
              className="text-muted-foreground whitespace-nowrap tabular-nums"
            >
              {formatIsoDate(transaction.date)}
            </TableCell>
            <TableCell card="title" className="font-medium">
              <div className="flex flex-wrap items-center gap-1.5">
                <span>{transaction.description}</span>
                {transaction.scheduled ? (
                  <Badge variant="secondary">{t.table.scheduled}</Badge>
                ) : null}
                {transaction.link ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={<span tabIndex={0} aria-label={transaction.link.ariaLabel} />}
                    >
                      <Link2 aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
                    </TooltipTrigger>
                    <TooltipContent>{transaction.link.ariaLabel}</TooltipContent>
                  </Tooltip>
                ) : null}
              </div>
              <div data-card-only className="text-muted-foreground mt-0.5 text-[12px] font-normal">
                {cardMetaLine(transaction)}
              </div>
            </TableCell>
            <TableCell card="hidden">
              {transaction.category ? (
                <Tooltip>
                  <TooltipTrigger render={<span tabIndex={0} />}>
                    {transaction.category.label}
                    <span className="text-muted-foreground">
                      {" "}
                      · {transaction.category.categoryLabel}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{transaction.category.sourceLabel}</TooltipContent>
                </Tooltip>
              ) : (
                <span className="text-warning">{t.category.uncategorized}</span>
              )}
            </TableCell>
            <TableCell card="hidden" className="text-muted-foreground">
              {transaction.institutionName} · {transaction.accountName}
            </TableCell>
            <TableCell
              card="aside"
              className="font-heading text-right whitespace-nowrap tabular-nums"
            >
              {transactionAmountLabel(transaction)}
            </TableCell>
            <TableCell
              card="actions"
              className="text-right"
              data-tour={index === 0 ? "transactions.category" : undefined}
            >
              <CategorizeTransactionDialog
                householdId={householdId}
                transaction={transaction.categorize}
                groups={groups}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
