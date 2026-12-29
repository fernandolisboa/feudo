"use client";

import { useActionState, useState } from "react";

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
import { initialActionState } from "@/lib/action-state";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";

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

function counterpartLine(link: LinkedCounterpartView): string {
  return interpolateAll(t.categorize.link.counterpart, {
    description: link.description,
    amount: link.amountLabel,
    date: link.dateLabel,
  });
}

export function CategorizeTransactionDialog({
  transaction,
  groups,
}: {
  transaction: CategorizableRow;
  groups: SubcategoryOptionGroup[];
}) {
  const [open, setOpen] = useState(false);
  const [createRule, setCreateRule] = useState(false);
  const [state, formAction, isPending] = useActionState(
    categorizeTransactionAction,
    initialActionState,
  );
  const [resetState, resetAction, isResetting] = useActionState(
    resetTransactionCategoryAction,
    initialActionState,
  );
  const [transferMarkState, transferMarkAction, isMarkingTransfer] = useActionState(
    setTransferMarkAction,
    initialActionState,
  );
  const [clearMarkState, clearMarkAction, isClearingMark] = useActionState(
    clearTransferMarkAction,
    initialActionState,
  );
  const [undoLinkState, undoAction, isUndoingLink] = useActionState(
    undoLinkAction,
    initialActionState,
  );
  const items = groups.flatMap((group) => group.options);
  const error =
    state.status === "error"
      ? state.message
      : resetState.status === "error"
        ? resetState.message
        : transferMarkState.status === "error"
          ? transferMarkState.message
          : clearMarkState.status === "error"
            ? clearMarkState.message
            : undoLinkState.status === "error"
              ? undoLinkState.message
              : null;
  const selectId = `categorize-${transaction.id}`;
  const patternId = `categorize-pattern-${transaction.id}`;

  useCloseOnSuccess(state, setOpen);
  useCloseOnSuccess(resetState, setOpen);
  useCloseOnSuccess(transferMarkState, setOpen);
  useCloseOnSuccess(clearMarkState, setOpen);
  useCloseOnSuccess(undoLinkState, setOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
        {transaction.link?.kind === "offset" ? (
          <>
            <DialogHeader>
              <DialogTitle>{t.categorize.link.sectionLabel}</DialogTitle>
              <DialogDescription>
                {transaction.description} · {transaction.amountLabel}
              </DialogDescription>
            </DialogHeader>
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <p className="text-[13px] tabular-nums">{counterpartLine(transaction.link)}</p>
            <p className="text-muted-foreground text-[13px]">{t.categorize.link.blocked}</p>
            <form action={undoAction}>
              <input type="hidden" name="transactionId" value={transaction.id} />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  {t.categorize.cancel}
                </Button>
                <Button type="submit" disabled={isUndoingLink}>
                  {t.categorize.link.undo}
                </Button>
              </DialogFooter>
            </form>
          </>
        ) : (
          <>
            <form action={formAction} className="flex flex-col gap-4">
              <input type="hidden" name="transactionId" value={transaction.id} />
              <input type="hidden" name="direction" value={transaction.type} />
              <DialogHeader>
                <DialogTitle>{t.categorize.title}</DialogTitle>
                <DialogDescription>
                  {transaction.description} · {transaction.amountLabel}
                </DialogDescription>
              </DialogHeader>

              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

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
                        {interpolate(
                          t.rules.onlyThisAmount,
                          "{amount}",
                          transaction.ruleAmountLabel,
                        )}
                      </Label>
                    )}
                  </div>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  {t.categorize.cancel}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {t.categorize.submit}
                </Button>
              </DialogFooter>
            </form>

            <div className="border-border flex flex-col gap-2 border-t pt-3">
              {transaction.isManual ? (
                <form action={resetAction}>
                  <input type="hidden" name="transactionId" value={transaction.id} />
                  <Button
                    type="submit"
                    variant="link"
                    size="sm"
                    disabled={isResetting}
                    className="px-0"
                  >
                    {t.categorize.resetAction}
                  </Button>
                </form>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <span className="text-muted-foreground text-[11px] tracking-wide uppercase">
                  {t.categorize.transfer.sectionLabel}
                </span>
                <div className="flex flex-wrap items-center gap-4">
                  <form action={transferMarkAction}>
                    <input type="hidden" name="transactionId" value={transaction.id} />
                    <input
                      type="hidden"
                      name="value"
                      value={transaction.isInternalTransfer ? "false" : "true"}
                    />
                    <Button
                      type="submit"
                      variant="link"
                      size="sm"
                      disabled={isMarkingTransfer}
                      className="px-0"
                    >
                      {transaction.isInternalTransfer
                        ? t.categorize.transfer.unmark
                        : t.categorize.transfer.mark}
                    </Button>
                  </form>
                  {transaction.hasTransferMark ? (
                    <form action={clearMarkAction}>
                      <input type="hidden" name="transactionId" value={transaction.id} />
                      <Button
                        type="submit"
                        variant="link"
                        size="sm"
                        disabled={isClearingMark}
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
                  <span className="text-muted-foreground text-[11px] tracking-wide uppercase">
                    {t.categorize.link.sectionLabel}
                  </span>
                  <p className="text-[13px] tabular-nums">{counterpartLine(transaction.link)}</p>
                  <form action={undoAction}>
                    <input type="hidden" name="transactionId" value={transaction.id} />
                    <Button
                      type="submit"
                      variant="link"
                      size="sm"
                      disabled={isUndoingLink}
                      className="px-0"
                    >
                      {t.categorize.link.undo}
                    </Button>
                  </form>
                </div>
              ) : null}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
