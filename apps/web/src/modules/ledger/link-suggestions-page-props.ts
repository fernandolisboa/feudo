import type { TransactionLinkKind } from "@feudo/core";

import { recordFinancialDataAccess } from "@/modules/audit";
import { formatIsoDate } from "@/lib/format-date";
import type { HouseholdSession } from "@/modules/households";
import { householdScope } from "@/modules/households";
import { getDb } from "@/platform/db/client";

import { transactionAmountLabel } from "./amount-label";
import { householdHasAccounts } from "./dashboard-lines";
import { computeLinkSuggestions } from "./link-suggestions";
import { t } from "./strings";

export type LinkSuggestionRow = {
  debitTransactionId: string;
  creditTransactionId: string;
  kind: TransactionLinkKind;
  dateLabel: string;
  amountLabel: string;
  accountLabel: string;
  debitDescription: string;
  creditDescription: string;
  kindLabel: string;
};

export type LinkSuggestionsProps = {
  items: LinkSuggestionRow[];
  pendingCount: number;
  hasAccounts: boolean;
};

// Everything the Vínculos page renders: computeLinkSuggestions' same window
// and currency as guided categorization, turned into display rows. The
// audit write (ADR-0008) happens only after the read succeeds, the same
// order as every other reader of financial data.
export async function getLinkSuggestionsProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<LinkSuggestionsProps> {
  const [{ rowById, suggestions }, hasAccounts] = await Promise.all([
    computeLinkSuggestions(session, now),
    householdHasAccounts(getDb(), householdScope(session)),
  ]);

  const debitDate = (link: (typeof suggestions)[number]) =>
    rowById.get(link.debitTransactionId)?.date ?? "";
  const newestFirst = [...suggestions].sort((a, b) => debitDate(b).localeCompare(debitDate(a)));

  const items: LinkSuggestionRow[] = newestFirst.flatMap((link): LinkSuggestionRow[] => {
    const debit = rowById.get(link.debitTransactionId);
    const credit = rowById.get(link.creditTransactionId);
    if (!debit || !credit) {
      return [];
    }
    return [
      {
        debitTransactionId: link.debitTransactionId,
        creditTransactionId: link.creditTransactionId,
        kind: link.kind,
        dateLabel: formatIsoDate(debit.date),
        amountLabel: transactionAmountLabel(debit),
        accountLabel: `${debit.institutionName} · ${debit.accountName}`,
        debitDescription: debit.description,
        creditDescription: credit.description,
        kindLabel: t.links.kind[link.kind],
      },
    ];
  });

  await recordFinancialDataAccess(session, "transactions");
  return { items, pendingCount: items.length, hasAccounts };
}
