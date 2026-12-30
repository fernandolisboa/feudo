"use client";

import { useActionState, useState } from "react";
import { UserPlus } from "lucide-react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import { inviteMemberAction } from "../actions";
import { t } from "../strings";
import { INVITABLE_ROLES, type InvitableRole } from "../validation";

const ROLE_ITEMS = INVITABLE_ROLES.map((role) => ({ value: role, label: t.casa.roles[role] }));

type InviteMemberDialogProps = { householdId: string; householdName: string };

export function InviteMemberDialog(props: InviteMemberDialogProps) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" data-tour="household.invite" />}>
        <UserPlus className="size-4" />
        {t.casa.inviteAction}
      </DialogTrigger>
      <DialogContent>
        <InviteMemberForm {...props} onOpenChange={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function InviteMemberForm({
  householdId,
  householdName,
  onOpenChange,
  holdWhile,
}: InviteMemberDialogProps & {
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [state, formAction, isPending] = useActionState(inviteMemberAction, initialActionState);
  useHoldDialog(holdWhile, isPending);

  useCloseOnSuccess(state, onOpenChange);

  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitableRole>("member");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="householdId" value={householdId} />
      <DialogHeader>
        <DialogTitle>{interpolate(t.casa.inviteDialog.title, "{name}", householdName)}</DialogTitle>
        <DialogDescription>{t.casa.inviteDialog.description}</DialogDescription>
      </DialogHeader>

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="invite-email">{t.casa.inviteDialog.emailLabel}</Label>
        <Input
          id="invite-email"
          name="email"
          type="email"
          autoComplete="off"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="invite-role">{t.casa.inviteDialog.roleLabel}</Label>
        <Select
          name="role"
          items={ROLE_ITEMS}
          value={role}
          onValueChange={(value) => {
            if (value !== null) {
              setRole(value);
            }
          }}
        >
          <SelectTrigger id="invite-role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLE_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {t.casa.inviteDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {t.casa.inviteDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
