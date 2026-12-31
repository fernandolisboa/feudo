import type { AccountType } from "../provider/provider";

type Balance = { type: AccountType; balanceCentavos: number };

// A card's stored balance is the used limit, positive when owed. The
// subtraction avoids the minus sign that negating zero would print.
export function displayedBalanceCentavos({ type, balanceCentavos }: Balance): number {
  return type === "credit_card" ? 0 - balanceCentavos : balanceCentavos;
}

export function isUsedLimit({ type, balanceCentavos }: Balance): boolean {
  return type === "credit_card" && balanceCentavos > 0;
}
