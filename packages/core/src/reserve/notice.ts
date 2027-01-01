import { RESERVE_TARGET_NOTICE_THRESHOLD_BASIS_POINTS } from "./constants";

export type ReserveTargetNoticeInput = {
  previousAverageFixedCostCentavos: number | null;
  previousAnalysisStart: string | null;
  currentAnalysisStart: string | null;
  previousPeopleHash: string | null;
  currentPeopleHash: string;
  hasOwnStarts: boolean;
  currentMultiple: number;
  nextTargetCentavos: number;
};

export type ReserveTargetNoticeResult = {
  notify: boolean;
  previousTargetCentavos: number;
};

// A record with no group was made before Feudo recorded who was in the
// averages: it still compares, unless someone now has a date of their own.
export function reserveBasisMoved(
  input: Pick<
    ReserveTargetNoticeInput,
    | "previousAnalysisStart"
    | "currentAnalysisStart"
    | "previousPeopleHash"
    | "currentPeopleHash"
    | "hasOwnStarts"
  >,
): boolean {
  if (input.previousAnalysisStart !== input.currentAnalysisStart) return true;
  if (input.previousPeopleHash === null) return input.hasOwnStarts;
  return input.previousPeopleHash !== input.currentPeopleHash;
}

// A raised notice stays through a change of people while everyone still counts
// from the household's date: only a move of the date itself retires it then.
export function reserveNoticeOutdated(input: Parameters<typeof reserveBasisMoved>[0]): boolean {
  if (input.previousAnalysisStart !== input.currentAnalysisStart) return true;
  return input.hasOwnStarts && reserveBasisMoved(input);
}

// Rescales the previous recorded average to the household's *current*
// multiple before comparing (previousTarget = previousAverage × current
// multiple), so changing only the multiple, with the same average fixed
// cost, never crosses the threshold on its own (CONTEXT.md, "Reserve
// target"). Floored at zero first, the same way computeReserveTarget floors
// the live target (target.ts): a negative previous average would otherwise
// make every later month's non-negative target look like a swing of more
// than 10%, notifying forever. Integer basis-point math only: strictly more
// than 10% notifies, exactly 10% does not. No previous record at all means
// no notice. previousTargetCentavos is always returned (0 with no previous
// record) so the caller persists the exact, already-floored value this
// function compared, instead of rescaling the raw average a second time. A
// previous average computed from another basis counts as no previous record,
// so changing a start or the people in it never notifies by itself.
export function shouldNotifyReserveTargetChange(
  input: ReserveTargetNoticeInput,
): ReserveTargetNoticeResult {
  if (input.previousAverageFixedCostCentavos === null || reserveBasisMoved(input)) {
    return { notify: false, previousTargetCentavos: 0 };
  }

  const previousTargetCentavos =
    Math.max(0, input.previousAverageFixedCostCentavos) * input.currentMultiple;
  const differenceCentavos = Math.abs(input.nextTargetCentavos - previousTargetCentavos);

  const notify =
    differenceCentavos * 10000 >
    previousTargetCentavos * RESERVE_TARGET_NOTICE_THRESHOLD_BASIS_POINTS;

  return { notify, previousTargetCentavos };
}
