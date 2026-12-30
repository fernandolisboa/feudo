"use client";

import { Checkbox } from "@/ui/checkbox";
import { Label } from "@/ui/label";

import { t } from "../strings";

export function SeparateAccountsCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Label className="flex items-start gap-2 text-sm font-normal">
      <Checkbox
        name="confirmedSeparate"
        className="mt-0.5"
        checked={checked}
        onCheckedChange={onChange}
        // The form reset React runs after an action restores this default;
        // without it the box shows ticked while its input is not.
        inputRef={(input) => {
          if (input) {
            input.defaultChecked = checked;
          }
        }}
      />
      <span>{t.connections.separateAccounts}</span>
    </Label>
  );
}
