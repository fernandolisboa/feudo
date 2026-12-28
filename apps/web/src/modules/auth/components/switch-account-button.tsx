"use client";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { t } from "../strings";
import { useSignOut } from "./use-sign-out";

export function SwitchAccountButton({ next }: { next?: string }) {
  const { errorMessage, isPending, signOut } = useSignOut(next);

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        variant="link"
        disabled={isPending}
        focusableWhenDisabled
        className="h-auto min-h-11 px-0 data-disabled:opacity-50 md:min-h-9"
        onClick={signOut}
      >
        {t.userMenu.switchAccount}
      </Button>
      {errorMessage ? (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
