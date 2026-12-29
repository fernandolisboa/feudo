import type { Kind, TransactionDirection } from "./categories/taxonomy";

export function isScheduled(date: string, todayIso: string): boolean {
  return date > todayIso;
}

export function splitScheduled<T extends { date: string }>(
  items: readonly T[],
  todayIso: string,
): { posted: T[]; scheduled: T[] } {
  return {
    posted: items.filter((item) => !isScheduled(item.date, todayIso)),
    scheduled: items.filter((item) => isScheduled(item.date, todayIso)),
  };
}

export type ScheduledSummary = {
  count: number;
  outgoingCentavos: number;
  incomingCentavos: number;
};

export function summarizeScheduled(
  items: readonly { kind: Kind | null; type: TransactionDirection; amountCentavos: number }[],
): ScheduledSummary {
  const counted = items.filter((item) => item.kind !== "transfer");
  const magnitudeOf = (direction: TransactionDirection) =>
    counted
      .filter((item) => item.type === direction)
      .reduce((total, item) => total + Math.abs(item.amountCentavos), 0);
  return {
    count: counted.length,
    outgoingCentavos: magnitudeOf("debit"),
    incomingCentavos: magnitudeOf("credit"),
  };
}
