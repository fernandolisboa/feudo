"use client";

import { useActionState, useId } from "react";

import { initialActionState } from "@/lib/action-state";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { Button } from "@/ui/button";
import { SectionHeader } from "@/ui/section-header";
import { useAnnouncedAction } from "@/ui/toast";

import { askAgainAboutAccountsAction } from "../actions";
import type { RepeatedPair } from "../repeated-accounts";
import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";

const askAgain = catchRejectedRequest(askAgainAboutAccountsAction);

export function SeparateAnswers({
  householdId,
  pairs,
}: {
  householdId: string;
  pairs: RepeatedPair[];
}) {
  if (pairs.length === 0) {
    return null;
  }
  return (
    <section className="mt-8">
      <SectionHeader title={t.repeated.answeredTitle} />
      <ul className="divide-border flex flex-col divide-y">
        {pairs.map((pair) => (
          <SeparateAnswer
            key={`${pair.older.accountId} ${pair.newer.accountId}`}
            householdId={householdId}
            pair={pair}
          />
        ))}
      </ul>
    </section>
  );
}

function SeparateAnswer({
  householdId,
  pair: { older, newer },
}: {
  householdId: string;
  pair: RepeatedPair;
}) {
  const [state, submit, isPending] = useActionState(
    useAnnouncedAction(askAgain),
    initialActionState,
  );
  const namesId = useId();
  const names = interpolateAll(t.repeated.answered, {
    older: older.accountName,
    olderPerson: older.personName,
    olderInstitution: older.institutionName,
    newer: newer.accountName,
    newerPerson: newer.personName,
    newerInstitution: newer.institutionName,
  });

  return (
    <li className="flex min-h-[var(--density-row)] flex-col gap-2 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div>
        <span id={namesId}>{names}</span>
        {state.status === "error" ? (
          <span role="alert" className="text-destructive mt-1 block">
            {state.message}
          </span>
        ) : null}
      </div>
      <form action={submit}>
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
          aria-label={interpolate(t.repeated.askAgainFor, "{accounts}", names)}
        >
          {isPending ? t.repeated.pending : t.repeated.askAgain}
        </Button>
      </form>
    </li>
  );
}
