"use client";

import { useActionState } from "react";

import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/table";
import { initialActionState } from "@/lib/action-state";
import { formatShortDate } from "@/lib/format-date";

import { cancelInvitationAction, resendInvitationAction } from "../actions";
import type { PendingInvitation } from "../membership";
import { t } from "../strings";

function CancelInvitationButton({
  householdId,
  invitationId,
}: {
  householdId: string;
  invitationId: string;
}) {
  const [state, formAction, isPending] = useActionState(cancelInvitationAction, initialActionState);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="invitationId" value={invitationId} />
      <Button type="submit" variant="ghost" disabled={isPending}>
        {t.casa.rowActions.cancelInvite}
      </Button>
      {state.status === "error" ? (
        <span className="text-destructive text-xs">{state.message}</span>
      ) : null}
    </form>
  );
}

function ResendInvitationButton({
  householdId,
  invitationId,
}: {
  householdId: string;
  invitationId: string;
}) {
  const [state, formAction, isPending] = useActionState(resendInvitationAction, initialActionState);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="invitationId" value={invitationId} />
      <Button type="submit" variant="ghost" disabled={isPending}>
        {t.casa.rowActions.resendInvite}
      </Button>
      {state.status === "error" ? (
        <span className="text-destructive text-xs">{state.message}</span>
      ) : null}
    </form>
  );
}

export function PendingInvitationsTable({
  householdId,
  invitations,
  timeZone,
}: {
  householdId: string;
  invitations: PendingInvitation[];
  timeZone: string;
}) {
  if (invitations.length === 0) {
    return (
      <p className="font-heading text-sm" data-tour="household.invitations">
        {t.casa.pendingInvitesEmpty}
      </p>
    );
  }

  return (
    <Table stackOnNarrow data-tour="household.invitations">
      <TableHeader>
        <TableRow>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.email}
          </TableHead>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.role}
          </TableHead>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.expires}
          </TableHead>
          <TableHead className="text-muted-foreground text-right text-[11px] tracking-wide uppercase">
            {t.casa.table.actions}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invitations.map((invitation) => (
          <TableRow key={invitation.id} className="h-[var(--density-row)]">
            <TableCell card="title" className="text-muted-foreground">
              <div className="flex flex-col gap-1">
                <span>{invitation.email}</span>
                {invitation.deliveryFailedAt ? (
                  <Badge variant="destructive" className="w-fit">
                    {t.casa.deliveryFailed}
                  </Badge>
                ) : null}
              </div>
            </TableCell>
            <TableCell label={t.casa.table.role}>
              <Badge variant="outline">{t.casa.roles[invitation.role]}</Badge>
            </TableCell>
            <TableCell
              label={t.casa.table.expires}
              className="text-muted-foreground whitespace-nowrap tabular-nums"
            >
              {formatShortDate(invitation.expiresAt, timeZone)}
            </TableCell>
            <TableCell card="footer" className="text-right">
              <div className="flex items-start justify-end gap-2">
                {invitation.deliveryFailedAt ? (
                  <ResendInvitationButton householdId={householdId} invitationId={invitation.id} />
                ) : null}
                <CancelInvitationButton householdId={householdId} invitationId={invitation.id} />
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
