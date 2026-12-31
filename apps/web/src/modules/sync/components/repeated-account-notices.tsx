"use client";

import { formatMoney } from "@feudo/core";
import { useActionState, useId } from "react";

import { initialActionState } from "@/lib/action-state";
import { formatIsoDate } from "@/lib/format-date";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { useAnnouncedAction } from "@/ui/toast";

import { mergeRepeatedAccountsAction, separateAccountsAction } from "../actions";
import type { RepeatedAccount, RepeatedPair } from "../repeated-accounts";
import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";
import { displayedBalanceCentavos, isUsedLimit } from "./displayed-balance";
import { useFocusAfterRemoval } from "./use-focus-after-removal";

const mergeAccounts = catchRejectedRequest(mergeRepeatedAccountsAction);
const keepApart = catchRejectedRequest(separateAccountsAction);

export function RepeatedAccountNotices({
  householdId,
  pairs,
}: {
  householdId: string;
  pairs: RepeatedPair[];
}) {
  useFocusAfterRemoval(pairs.length);
  return pairs.map((pair) => (
    <RepeatedAccountNotice
      key={`${pair.older.accountId} ${pair.newer.accountId}`}
      householdId={householdId}
      pair={pair}
    />
  ));
}

// Two accounts can share a name, so each is also told by what it holds.
function detailsOf(account: RepeatedAccount): string {
  const usedLimit = isUsedLimit(account);
  const amount = formatMoney({
    amountCentavos: usedLimit ? account.balanceCentavos : displayedBalanceCentavos(account),
    currency: account.currency,
  });
  return [
    account.personName,
    account.institutionName,
    interpolate(usedLimit ? t.repeated.usedLimit : t.repeated.balance, "{amount}", amount),
    account.dueDate && interpolate(t.repeated.due, "{date}", formatIsoDate(account.dueDate)),
  ]
    .filter((detail) => detail !== null)
    .join(", ");
}

function RepeatedAccountNotice({
  householdId,
  pair: { older, newer },
}: {
  householdId: string;
  pair: RepeatedPair;
}) {
  const [merged, merge, isMerging] = useActionState(
    useAnnouncedAction(mergeAccounts),
    initialActionState,
  );
  const [separated, separate, isSeparating] = useActionState(
    useAnnouncedAction(keepApart),
    initialActionState,
  );
  const isPending = isMerging || isSeparating;
  const failure = [merged, separated].find((state) => state.status === "error");
  const questionId = useId();
  const answers = [
    { action: merge, label: t.repeated.same, isRunning: isMerging },
    { action: separate, label: t.repeated.separate, isRunning: isSeparating },
  ];

  return (
    <Notice
      action={
        <div className="mt-2 grid gap-2 sm:mt-0 sm:flex">
          {answers.map(({ action, label, isRunning }) => (
            <form key={label} action={action}>
              <input type="hidden" name="householdId" value={householdId} />
              <input type="hidden" name="accountId" value={newer.accountId} />
              <input type="hidden" name="otherAccountId" value={older.accountId} />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                disabled={isPending}
                focusableWhenDisabled
                aria-describedby={questionId}
              >
                {isRunning ? t.repeated.pending : label}
              </Button>
            </form>
          ))}
        </div>
      }
    >
      <span id={questionId}>
        {interpolateAll(t.repeated.question, {
          newer: newer.accountName,
          newerDetails: detailsOf(newer),
          older: older.accountName,
          olderDetails: detailsOf(older),
        })}
      </span>
      {failure?.status === "error" ? (
        <span role="alert" className="text-destructive mt-1 block">
          {failure.message}
        </span>
      ) : null}
    </Notice>
  );
}
