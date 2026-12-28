import { ROUTES } from "@/lib/routes";
import type { BankComparison } from "@feudo/core";
import { institutionById } from "@feudo/core/reference-data";

export function bankHref(institutionId: string): string {
  return `${ROUTES.banks}/${institutionId}`;
}

export function institutionName(institutionId: string): string {
  return institutionById(institutionId)?.name ?? institutionId;
}

export function isInUse(comparison: BankComparison, institutionId: string): boolean {
  return comparison.current.some((score) => score.institutionId === institutionId);
}
