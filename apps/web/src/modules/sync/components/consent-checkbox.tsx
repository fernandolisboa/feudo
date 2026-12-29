"use client";

import { useState } from "react";

import { Checkbox } from "@/ui/checkbox";
import { Label } from "@/ui/label";

import { t } from "../strings";

export function ConsentCheckbox() {
  const [accepted, setAccepted] = useState(false);

  return (
    <Label className="flex items-start gap-2 text-sm font-normal">
      <Checkbox
        name="accepted"
        required
        className="mt-0.5"
        checked={accepted}
        onCheckedChange={setAccepted}
        // The form reset React runs after an action restores this default;
        // without it the box shows ticked while its input is not.
        inputRef={(input) => {
          if (input) {
            input.defaultChecked = accepted;
          }
        }}
      />
      <span>{t.consent.checkbox}</span>
    </Label>
  );
}
