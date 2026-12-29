"use client";

import { useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { initialActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { DEFAULT_RESERVE_MULTIPLE, MAX_RESERVE_MULTIPLE, MIN_RESERVE_MULTIPLE } from "@feudo/core";

import { createHouseholdAction } from "../actions";
import { t } from "../strings";
import { DEFAULT_TIME_ZONE, IANA_TIME_ZONES } from "../validation";

const TIME_ZONE_ITEMS = IANA_TIME_ZONES.map((timeZone) => ({ value: timeZone, label: timeZone }));

const RESERVE_MULTIPLE_ITEMS = Array.from(
  { length: MAX_RESERVE_MULTIPLE - MIN_RESERVE_MULTIPLE + 1 },
  (_, index) => {
    const months = String(MIN_RESERVE_MULTIPLE + index);
    return { value: months, label: months };
  },
);

export function OnboardingForm() {
  const [state, formAction, isPending] = useActionState(
    refuseWhenOffline(createHouseholdAction, t.errors.offline),
    initialActionState,
  );
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [name, setName] = useState("");
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE);
  const [reserveMultiple, setReserveMultiple] = useState(String(DEFAULT_RESERVE_MULTIPLE));

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">{t.onboarding.nameLabel}</Label>
        <Input
          id="name"
          name="name"
          placeholder={t.onboarding.namePlaceholder}
          autoComplete="off"
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="timeZone">{t.onboarding.timeZoneLabel}</Label>
        <Select
          name="timeZone"
          items={TIME_ZONE_ITEMS}
          value={timeZone}
          onValueChange={(value) => {
            if (value !== null) {
              setTimeZone(value);
            }
          }}
        >
          <SelectTrigger id="timeZone">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TIME_ZONE_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="reserveMultiple">{t.onboarding.reserveMultipleLabel}</Label>
        <Select
          name="reserveMultiple"
          items={RESERVE_MULTIPLE_ITEMS}
          value={reserveMultiple}
          onValueChange={(value) => {
            if (value !== null) {
              setReserveMultiple(value);
            }
          }}
        >
          <SelectTrigger id="reserveMultiple">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RESERVE_MULTIPLE_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-sm">{t.onboarding.reserveMultipleHelp}</p>
      </div>

      <Button type="submit" disabled={isPending}>
        {t.onboarding.submit}
      </Button>
    </form>
  );
}
