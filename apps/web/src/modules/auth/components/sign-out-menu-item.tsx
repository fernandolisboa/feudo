"use client";

import { LogOut } from "lucide-react";

import { DropdownMenuItem } from "@/ui/dropdown-menu";
import { t } from "../strings";
import { useSignOut } from "./use-sign-out";

export function SignOutMenuItem() {
  const { errorMessage, isPending, signOut } = useSignOut();

  return (
    <>
      <DropdownMenuItem
        variant="destructive"
        onClick={signOut}
        disabled={isPending}
        closeOnClick={false}
      >
        <LogOut className="size-4" />
        {t.userMenu.signOut}
      </DropdownMenuItem>
      {errorMessage ? (
        <p role="alert" className="text-destructive px-1.5 py-1 text-xs">
          {errorMessage}
        </p>
      ) : null}
    </>
  );
}
