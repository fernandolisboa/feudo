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
      />
      <span>{t.consent.checkbox}</span>
    </Label>
  );
}
