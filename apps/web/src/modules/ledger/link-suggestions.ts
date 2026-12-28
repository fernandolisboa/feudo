import { cache } from "react";

import {
  suggestLinks,
  type DismissedLinkPair,
  type LinkableTransaction,
  type TransactionLink,
} from "@feudo/core";

import type { HouseholdSession } from "@/modules/households";
import { householdScope } from "@/modules/households";
import { getDb } from "@/platform/db/client";

import { readCategorizationWindow } from "./categorization-window";
import type { ResolvedLedgerRow } from "./resolve-ledger-rows";
import { createTransactionLinkRepository } from "./transaction-link-repository";

// row.internalTransfer is null for a transferMark of false, so the raw mark
// is read here: a transaction the household already marked either way is
// never offered as a new link suggestion.
function toLinkable(row: ResolvedLedgerRow): LinkableTransaction {
  return {
    id: row.id,
    accountId: row.accountId,
    date: row.date,
    occurredAt: row.occurredAt,
    amountCentavos: row.amountCentavos,
    currency: row.currency,
    type: row.type,
    subcategory: row.categorization?.subcategory ?? null,
    kind: row.kind,
    isInternalTransfer: row.transferMark !== null,
    isLinked: row.link !== null,
  };
}

export type LinkSuggestionCandidates = {
  rowById: ReadonlyMap<string, ResolvedLedgerRow>;
  suggestions: TransactionLink[];
};

// The one read behind both the Vínculos part and every write that confirms
// or confirms-all a link: the same window and currency guided categorization
// reads (readCategorizationWindow), mapped into packages/core's
// LinkableTransaction and run through the one pure suggestLinks function,
// alongside this household's own dismissals. A write that re-reads this
// right before confirming is re-validating the pair against the live
// suggestion list, never trusting what the client sent. cache()d so the
// section row's count and the Vínculos page, called with the same `now`,
// share one read per render; outside a render cache() is a no-op.
async function computeLinkSuggestionsUncached(
  session: HouseholdSession,
  now: Date,
): Promise<LinkSuggestionCandidates> {
  const [{ rows }, dismissals]: [{ rows: ResolvedLedgerRow[] }, DismissedLinkPair[]] =
    await Promise.all([
      readCategorizationWindow(session, now),
      createTransactionLinkRepository(householdScope(session)).listDismissals(getDb()),
    ]);
  const suggestions = suggestLinks(rows.map(toLinkable), dismissals);
  return { rowById: new Map(rows.map((row) => [row.id, row])), suggestions };
}

export const computeLinkSuggestions = cache(computeLinkSuggestionsUncached);

// The section row's count. It shows no transaction, so it records no access
// (ADR-0008); the Vínculos page records its own.
export async function countLinkSuggestions(session: HouseholdSession, now: Date): Promise<number> {
  const { suggestions } = await computeLinkSuggestions(session, now);
  return suggestions.length;
}
