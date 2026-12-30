"use client";

import { useActionState, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/ui/select";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { submitKeepingFields } from "@/lib/submit-keeping-fields";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import type { TransactionDirection } from "@feudo/core";
import {
  categorizeTransactionAction,
  clearTransferMarkAction,
  resetTransactionCategoryAction,
  setTransferMarkAction,
  undoLinkAction,
} from "../actions";
import type { LinkedCounterpartView } from "../page-props";
import { t } from "../strings";
import { RULE_PATTERN_MAX_LENGTH } from "../validation";

export type SubcategoryOptionGroup = {
  label: string;
  options: { value: string; label: string }[];
};

export type CategorizableRow = {
  id: string;
  description: string;
  amountLabel: string;
  type: TransactionDirection;
  subcategoryValue: string | null;
  isCategorized: boolean;
  isManual: boolean;
  isInternalTransfer: boolean;
  hasTransferMark: boolean;
  suggestedPattern: string;
  ruleAmountLabel: string | null;
  link: LinkedCounterpartView | null;
};

type Attempt = {
  kind: "categorize" | "reset" | "mark" | "clearMark" | "undoLink";
  formData: FormData;
};

function runAttempt(state: ActionState, { kind, formData }: Attempt): Promise<ActionState> {
  switch (kind) {
    case "categorize":
      return categorizeTransactionAction(state, formData);
    case "reset":
      return resetTransactionCategoryAction(state, formData);
    case "mark":
      return setTransferMarkAction(state, formData);
    case "clearMark":
      return clearTransferMarkAction(state, formData);
    case "undoLink":
      return undoLinkAction(state, formData);
  }
}

const SECTION_LABEL_CLASS = "text-muted-foreground text-[11px] tracking-wide uppercase";

export function CategorizeTransactionDialog({
  householdId,
  transaction,
  groups,
}: {
  householdId: string;
  transaction: CategorizableRow;
  groups: SubcategoryOptionGroup[];
}) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={interpolate(
              transaction.isCategorized ? t.categorize.changeFor : t.categorize.actionFor,
              "{description}",
              transaction.description,
            )}
          />
        }
      >
        {transaction.isCategorized ? t.categorize.change : t.categorize.action}
      </DialogTrigger>
      <DialogContent>
        <CategorizeContent
          householdId={householdId}
          transaction={transaction}
          groups={groups}
          onOpenChange={setOpen}
          holdWhile={holdWhile}
        />
      </DialogContent>
    </Dialog>
  );
}

// Mounted only while the dialog is open, so every opening starts clean.
function CategorizeContent({
  householdId,
  transaction,
  groups,
  onOpenChange,
  holdWhile,
}: {
  householdId: string;
  transaction: CategorizableRow;
  groups: SubcategoryOptionGroup[];
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [createRule, setCreateRule] = useState(false);
  const [state, dispatch, isPending] = useActionState(runAttempt, initialActionState);
  const items = groups.flatMap((group) => group.options);
  const formId = `categorize-form-${transaction.id}`;
  const selectId = `categorize-${transaction.id}`;
  const patternId = `categorize-pattern-${transaction.id}`;

  useHoldDialog(holdWhile, isPending);

  useEffect(() => {
    if (state.status === "success") {
      onOpenChange(false);
    }
  }, [state, onOpenChange]);

  function submit(kind: Attempt["kind"]) {
    return submitKeepingFields((formData) => {
      dispatch({ kind, formData });
    });
  }

  const header = (title: string) => (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {transaction.description} · {transaction.amountLabel}
        </DialogDescription>
      </DialogHeader>
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );

  const cancelButton = (
    <Button
      type="button"
      variant="outline"
      disabled={isPending}
      onClick={() => {
        onOpenChange(false);
      }}
    >
      {t.categorize.cancel}
    </Button>
  );

  if (transaction.link?.kind === "offset") {
    return (
      <>
        {header(t.categorize.link.sectionLabel)}
        <p className="text-[13px] tabular-nums">{transaction.link.ariaLabel}</p>
        <p className="text-muted-foreground text-[13px]">{t.categorize.link.blocked}</p>
        <form id={formId} onSubmit={submit("undoLink")} hidden>
          <input type="hidden" name="transactionId" value={transaction.id} />
        </form>
        <DialogFooter>
          {cancelButton}
          <Button type="submit" form={formId} disabled={isPending}>
            {t.categorize.link.undo}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <>
      {header(t.categorize.title)}

      <form id={formId} onSubmit={submit("categorize")} className="flex flex-col gap-4">
        <input type="hidden" name="householdId" value={householdId} />
        <input type="hidden" name="transactionId" value={transaction.id} />
        <input type="hidden" name="direction" value={transaction.type} />

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={selectId}>{t.categorize.label}</Label>
          <Select
            name="subcategory"
            items={items}
            defaultValue={transaction.subcategoryValue ?? undefined}
            required
          >
            <SelectTrigger id={selectId} className="w-full">
              <SelectValue placeholder={t.categorize.placeholder} />
            </SelectTrigger>
            <SelectContent>
              {groups.map((group) => (
                <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label className="items-start gap-2 font-normal">
            <Checkbox
              name="createRule"
              checked={createRule}
              onCheckedChange={setCreateRule}
              className="mt-0.5"
            />
            {t.categorize.createRule}
          </Label>
          {createRule ? (
            <div className="flex flex-col gap-1.5 pl-6">
              <Label htmlFor={patternId} className="sr-only">
                {t.categorize.patternLabel}
              </Label>
              <Input
                id={patternId}
                name="pattern"
                defaultValue={transaction.suggestedPattern}
                maxLength={RULE_PATTERN_MAX_LENGTH}
                required
              />
              <p className="text-muted-foreground text-xs">
                {t.categorize.patternHint} {t.categorize.direction[transaction.type]}
              </p>
              {transaction.ruleAmountLabel === null ? null : (
                <Label className="items-start gap-2 font-normal tabular-nums">
                  <Checkbox name="onlyThisAmount" className="mt-0.5" />
                  {interpolate(t.rules.onlyThisAmount, "{amount}", transaction.ruleAmountLabel)}
                </Label>
              )}
            </div>
          ) : null}
        </div>
      </form>

      <div className="border-border flex flex-col gap-2 border-t pt-3">
        {transaction.isManual ? (
          <form onSubmit={submit("reset")}>
            <input type="hidden" name="transactionId" value={transaction.id} />
            <Button type="submit" variant="link" size="sm" disabled={isPending} className="px-0">
              {t.categorize.resetAction}
            </Button>
          </form>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <span className={SECTION_LABEL_CLASS}>{t.categorize.transfer.sectionLabel}</span>
          <div className="flex flex-wrap items-center gap-4">
            <form onSubmit={submit("mark")}>
              <input type="hidden" name="transactionId" value={transaction.id} />
              <input
                type="hidden"
                name="value"
                value={transaction.isInternalTransfer ? "false" : "true"}
              />
              <Button type="submit" variant="link" size="sm" disabled={isPending} className="px-0">
                {transaction.isInternalTransfer
                  ? t.categorize.transfer.unmark
                  : t.categorize.transfer.mark}
              </Button>
            </form>
            {transaction.hasTransferMark ? (
              <form onSubmit={submit("clearMark")}>
                <input type="hidden" name="transactionId" value={transaction.id} />
                <Button
                  type="submit"
                  variant="link"
                  size="sm"
                  disabled={isPending}
                  className="px-0"
                >
                  {t.categorize.transfer.backToAutomatic}
                </Button>
              </form>
            ) : null}
          </div>
        </div>
        {transaction.link ? (
          <div className="flex flex-col gap-1.5">
            <span className={SECTION_LABEL_CLASS}>{t.categorize.link.sectionLabel}</span>
            <p className="text-[13px] tabular-nums">
              {interpolateAll(t.categorize.link.counterpart, {
                description: transaction.link.description,
                amount: transaction.link.amountLabel,
                date: transaction.link.dateLabel,
              })}
            </p>
            <form onSubmit={submit("undoLink")}>
              <input type="hidden" name="transactionId" value={transaction.id} />
              <Button type="submit" variant="link" size="sm" disabled={isPending} className="px-0">
                {t.categorize.link.undo}
              </Button>
            </form>
          </div>
        ) : null}
      </div>

      <DialogFooter>
        {cancelButton}
        <Button type="submit" form={formId} disabled={isPending}>
          {t.categorize.submit}
        </Button>
      </DialogFooter>
    </>
  );
}
