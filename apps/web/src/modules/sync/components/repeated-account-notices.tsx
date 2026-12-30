"use client";

import { useActionState, useId } from "react";

import { initialActionState } from "@/lib/action-state";
import { interpolateAll } from "@/lib/interpolate";
import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { useAnnouncedAction } from "@/ui/toast";

import { mergeRepeatedAccountsAction, separateAccountsAction } from "../actions";
import type { RepeatedPair } from "../repeated-accounts";
import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";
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
          newerPerson: newer.personName,
          newerInstitution: newer.institutionName,
          older: older.accountName,
          olderPerson: older.personName,
          olderInstitution: older.institutionName,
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
