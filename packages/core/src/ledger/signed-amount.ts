import type { TransactionDirection } from "./categories/taxonomy";

// Providers do not agree on the stored sign (a card purchase arrives positive,
// a bank debit negative), so every amount shown or exported takes it from type.
export function signedAmountCentavos(transaction: {
  type: TransactionDirection;
  amountCentavos: number;
}): number {
  const magnitude = Math.abs(transaction.amountCentavos);
  return transaction.type === "debit" ? 0 - magnitude : magnitude;
}
