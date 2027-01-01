"use client";

import { startTransition, useActionState, useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { blockWriteWhenOffline } from "@/lib/offline-writes";

import { updateMemberAnalysisStartAction, updateMemberRoleAction } from "../actions";
import type { HouseholdMember } from "../membership";
import { LeaveHouseholdDialog, type LeavingHousehold } from "./leave-household-dialog";
import { MemberStartDialog } from "./member-start-dialog";
import { RemoveMemberDialog } from "./remove-member-dialog";
import { t } from "../strings";
import { TransferOwnershipDialog } from "./transfer-ownership-dialog";

type DialogKind = "remove" | "leave" | "transfer" | "start" | null;

export function MemberRowActions({
  member,
  currentUserId,
  viewerRole,
  isLastMember,
  household,
  ownStart,
  todayIso,
}: {
  member: HouseholdMember;
  currentUserId: string;
  viewerRole: "owner" | "admin" | "member";
  isLastMember: boolean;
  household: LeavingHousehold;
  ownStart: string | null;
  todayIso: string;
}) {
  const [openDialog, setOpenDialog] = useState<DialogKind>(null);
  const [roleState, roleFormAction, isRoleUpdatePending] = useActionState(
    updateMemberRoleAction,
    initialActionState,
  );
  const [startState, startFormAction, isStartPending] = useActionState(
    updateMemberAnalysisStartAction,
    initialActionState,
  );
  const isPending = isRoleUpdatePending || isStartPending;

  const isSelf = member.userId === currentUserId;
  const isOwnerRow = member.role === "owner";
  const canManage = viewerRole === "owner" || viewerRole === "admin";

  const canToggleRole = canManage && !isOwnerRow && !isSelf;
  const canRemove = canManage && !isOwnerRow && !isSelf;
  // The owner can leave too, but only when they are also the household's
  // last member: leaving then asks for the household's deletion (households.
  // leaveHousehold) instead of requiring a transfer that has nobody left to
  // transfer to.
  const canLeave = isSelf && (!isOwnerRow || isLastMember);
  const canTransferTo = viewerRole === "owner" && !isSelf && !isOwnerRow;

  const hasAnyAction = canManage || canLeave;

  function handleRoleToggle(nextRole: "admin" | "member") {
    if (blockWriteWhenOffline()) {
      return;
    }
    const formData = new FormData();
    formData.set("householdId", household.id);
    formData.set("memberId", member.id);
    formData.set("role", nextRole);
    roleFormAction(formData);
  }

  function followHousehold() {
    if (blockWriteWhenOffline()) {
      return;
    }
    const formData = new FormData();
    formData.set("householdId", household.id);
    formData.set("memberId", member.id);
    formData.set("intent", "clear");
    startTransition(() => {
      startFormAction(formData);
    });
  }

  if (!hasAnyAction) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.casa.table.actions}
              disabled={isPending}
              focusableWhenDisabled
              className="data-disabled:opacity-50"
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-auto max-w-[min(18rem,var(--available-width))] wrap-anywhere"
        >
          {canToggleRole && member.role === "member" ? (
            <DropdownMenuItem
              disabled={isRoleUpdatePending}
              onClick={() => {
                handleRoleToggle("admin");
              }}
            >
              {t.casa.rowActions.makeAdmin}
            </DropdownMenuItem>
          ) : null}
          {canToggleRole && member.role === "admin" ? (
            <DropdownMenuItem
              disabled={isRoleUpdatePending}
              onClick={() => {
                handleRoleToggle("member");
              }}
            >
              {t.casa.rowActions.makeMember}
            </DropdownMenuItem>
          ) : null}
          {canManage ? (
            <DropdownMenuItem
              onClick={() => {
                setOpenDialog("start");
              }}
            >
              {t.casa.rowActions.setStart}
            </DropdownMenuItem>
          ) : null}
          {canManage && ownStart !== null ? (
            <DropdownMenuItem disabled={isStartPending} onClick={followHousehold}>
              {t.casa.rowActions.followHousehold}
            </DropdownMenuItem>
          ) : null}
          {canTransferTo ? (
            <DropdownMenuItem
              onClick={() => {
                setOpenDialog("transfer");
              }}
            >
              {interpolate(t.casa.rowActions.transferTo, "{name}", member.name)}
            </DropdownMenuItem>
          ) : null}
          {canRemove ? (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                setOpenDialog("remove");
              }}
            >
              {t.casa.rowActions.remove}
            </DropdownMenuItem>
          ) : null}
          {canLeave ? (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                setOpenDialog("leave");
              }}
            >
              {t.casa.rowActions.leave}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {roleState.status === "error" ? (
        <Alert variant="destructive" className="mt-2">
          <AlertDescription>{roleState.message}</AlertDescription>
        </Alert>
      ) : null}
      {startState.status === "error" ? (
        <Alert variant="destructive" className="mt-2">
          <AlertDescription>{startState.message}</AlertDescription>
        </Alert>
      ) : null}

      <MemberStartDialog
        memberId={member.id}
        memberName={member.name}
        householdId={household.id}
        ownStart={ownStart}
        todayIso={todayIso}
        open={openDialog === "start"}
        onOpenChange={(open) => {
          setOpenDialog(open ? "start" : null);
        }}
      />
      <RemoveMemberDialog
        memberId={member.id}
        memberName={member.name}
        householdId={household.id}
        open={openDialog === "remove"}
        onOpenChange={(open) => {
          setOpenDialog(open ? "remove" : null);
        }}
      />
      <TransferOwnershipDialog
        memberId={member.id}
        memberName={member.name}
        householdId={household.id}
        open={openDialog === "transfer"}
        onOpenChange={(open) => {
          setOpenDialog(open ? "transfer" : null);
        }}
      />
      <LeaveHouseholdDialog
        household={household}
        viewerId={currentUserId}
        open={openDialog === "leave"}
        onOpenChange={(open) => {
          setOpenDialog(open ? "leave" : null);
        }}
        isLastMember={isLastMember}
      />
    </>
  );
}
