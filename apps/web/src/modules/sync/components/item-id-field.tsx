"use client";

import { useEffect, useRef } from "react";

import { Input } from "@/ui/input";
import { Label } from "@/ui/label";

import { t } from "../strings";

export type ItemIdFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  // An object rather than the message: a second refusal with the same words is
  // a new object, so focus returns to the field again.
  error: { message: string } | null;
};

export function ItemIdField({ id, label, value, onChange, error }: ItemIdFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const describedBy = [error ? errorId : null, helpId].filter(Boolean).join(" ");

  useEffect(() => {
    if (error) {
      inputRef.current?.focus();
    }
  }, [error]);

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        ref={inputRef}
        id={id}
        name="providerItemId"
        autoComplete="off"
        spellCheck={false}
        required
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-destructive text-xs">
          {error.message}
        </p>
      ) : null}
      <p id={helpId} className="text-muted-foreground text-xs">
        {t.form.itemIdHelp}
      </p>
    </div>
  );
}
