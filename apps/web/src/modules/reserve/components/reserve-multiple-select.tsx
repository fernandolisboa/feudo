"use client";

import { useId } from "react";

import { MAX_RESERVE_MULTIPLE, MIN_RESERVE_MULTIPLE } from "@feudo/core";

import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { useClearAnnouncement } from "@/ui/toast";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { useActionInTransition } from "@/lib/use-action-in-transition";

import { updateReserveMultipleAction } from "../actions";
import { t } from "../strings";

const ITEMS = Array.from(
  { length: MAX_RESERVE_MULTIPLE - MIN_RESERVE_MULTIPLE + 1 },
  (_, index) => {
    const months = String(MIN_RESERVE_MULTIPLE + index);
    return { value: months, label: interpolate(t.multipleSelect.option, "{multiple}", months) };
  },
);

export function ReserveMultipleSelect({
  householdId,
  multiple,
}: {
  householdId: string;
  multiple: number;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.failed);

  const triggerId = useId();
  const updateMultiple = useClearAnnouncement(updateReserveMultipleAction);

  function handleValueChange(value: string | null) {
    if (value === null || Number(value) === multiple) {
      return;
    }
    const formData = new FormData();
    formData.set("householdId", householdId);
    formData.set("reserveMultiple", value);
    run(() => updateMultiple(initialActionState, formData));
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Label htmlFor={triggerId} className="text-muted-foreground text-[13px] font-normal">
          {t.multipleSelect.label}
        </Label>
        <Select
          items={ITEMS}
          value={String(multiple)}
          onValueChange={handleValueChange}
          disabled={isPending}
        >
          <SelectTrigger id={triggerId} className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {errorMessage ? (
        <span role="alert" className="text-destructive text-xs">
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
