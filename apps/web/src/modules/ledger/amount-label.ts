import { formatMoney, signedAmountCentavos, type TransactionDirection } from "@feudo/core";

export function transactionAmountLabel(row: {
  type: TransactionDirection;
  amountCentavos: number;
  currency: string;
}): string {
  return formatMoney({ amountCentavos: signedAmountCentavos(row), currency: row.currency });
}
