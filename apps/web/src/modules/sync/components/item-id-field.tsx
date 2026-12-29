"use client";

import { useEffect, useRef } from "react";

import { Input } from "@/ui/input";
import { Label } from "@/ui/label";

export type ItemIdFieldProps = {
  id: string;
  label: string;
  help?: string;
  value: string;
  onChange: (value: string) => void;
  // An object rather than the message: a second refusal with the same words is
  // a new object, so focus returns to the field again.
  error: { message: string } | null;
};

export function ItemIdField({ id, label, help, value, onChange, error }: ItemIdFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const describedBy = [error ? errorId : null, help ? helpId : null].filter(Boolean).join(" ");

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
        placeholder="00000000-0000-0000-0000-000000000000"
        required
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-destructive text-xs">
          {error.message}
        </p>
      ) : null}
      {help ? (
        <p id={helpId} className="text-muted-foreground text-xs">
          {help}
        </p>
      ) : null}
    </div>
  );
}
