import { firstCompleteMonth, firstCountedMonth } from "./analysis-start";
import type { YearMonth } from "./year-month";

// A start of null means everything counts, so it is earlier than any date.
export type CalculationStarts = {
  householdStart: string | null;
  people: ReadonlyMap<string, string | null>;
  accounts: ReadonlyMap<string, string | null>;
  hasOwnStarts: boolean;
};

export type AveragesBasis = {
  start: string | null;
  firstMonth: YearMonth | null;
  previousGroup: boolean;
};

export type SharedStart = { differ: false; start: string | null } | { differ: true };

function isLater(start: string | null, than: string | null): boolean {
  return start !== null && (than === null || start > than);
}

function earliestOf(starts: readonly (string | null)[]): string | null {
  return starts.reduce((earliest, start) => (isLater(earliest, start) ? start : earliest));
}

export function calculationStarts(input: {
  householdStart: string | null;
  ownStarts: ReadonlyMap<string, string>;
  accounts: readonly { id: string; peopleIds: readonly string[] }[];
}): CalculationStarts {
  const { householdStart, ownStarts } = input;
  const startOf = (userId: string) => ownStarts.get(userId) ?? householdStart;
  const userIds = [...new Set(input.accounts.flatMap((account) => account.peopleIds))];
  return {
    householdStart,
    people: new Map(userIds.map((userId) => [userId, startOf(userId)])),
    accounts: new Map(
      input.accounts.map((account) => [
        account.id,
        account.peopleIds.length === 0
          ? householdStart
          : earliestOf(account.peopleIds.map(startOf)),
      ]),
    ),
    hasOwnStarts: userIds.some((userId) => ownStarts.has(userId)),
  };
}

export function accountStart(starts: CalculationStarts, accountId: string): string | null {
  const start = starts.accounts.get(accountId);
  return start === undefined ? starts.householdStart : start;
}

export function earliestStart(starts: CalculationStarts): string | null {
  return starts.accounts.size === 0
    ? starts.householdStart
    : earliestOf([...starts.accounts.values()]);
}

// While nobody has an account, the household's date is the only start there is.
function distinctStarts(starts: CalculationStarts): (string | null)[] {
  return starts.people.size === 0 ? [starts.householdStart] : [...new Set(starts.people.values())];
}

export function sharedStart(starts: CalculationStarts): SharedStart {
  const [first = null, ...others] = distinctStarts(starts);
  return others.length === 0 ? { differ: false, start: first } : { differ: true };
}

export function startsInMonth(
  starts: CalculationStarts,
  month: YearMonth,
): { start: string; userIds: string[] }[] {
  const byStart = new Map<string, string[]>();
  for (const [userId, start] of starts.people) {
    if (start === null || firstCountedMonth(start) !== month) continue;
    byStart.set(start, [...(byStart.get(start) ?? []), userId]);
  }
  return [...byStart]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, userIds]) => ({ start, userIds }));
}

// The latest start with a complete month before `referenceMonth`, which is the
// month the averaged window stops short of. Months before it must be over.
export function averagesBasis(
  starts: CalculationStarts,
  referenceMonth: YearMonth,
): AveragesBasis | null {
  const candidates = distinctStarts(starts);
  const qualifying = candidates.filter(
    (start) => start === null || firstCompleteMonth(start) < referenceMonth,
  );
  if (qualifying.length === 0) return null;
  const latest = qualifying.reduce((found, start) => (isLater(start, found) ? start : found));
  return {
    start: latest,
    firstMonth: latest === null ? null : firstCompleteMonth(latest),
    previousGroup: candidates.some(
      (start) =>
        start !== null && isLater(start, latest) && firstCountedMonth(start) <= referenceMonth,
    ),
  };
}

export function linesInBasis<Line extends { accountId: string; month: YearMonth }>(
  starts: CalculationStarts,
  basis: AveragesBasis,
  lines: readonly Line[],
): Line[] {
  return lines.filter(
    (line) =>
      !isLater(accountStart(starts, line.accountId), basis.start) &&
      (basis.firstMonth === null || line.month >= basis.firstMonth),
  );
}

export type ReportedStart = {
  start: string | null;
  scope: "everyone" | "averages" | "earliest";
};

// The one date quoted outside the screens that name people: the shared start,
// or the one the averages are based on while starts differ.
export function reportedStart(starts: CalculationStarts, currentMonth: YearMonth): ReportedStart {
  const shared = sharedStart(starts);
  if (!shared.differ) return { start: shared.start, scope: "everyone" };
  const basis = averagesBasis(starts, currentMonth);
  return basis === null
    ? { start: earliestStart(starts), scope: "earliest" }
    : { start: basis.start, scope: "averages" };
}

export function peopleFingerprint(starts: CalculationStarts): string {
  return [...starts.people]
    .map(([userId, start]) => `${userId}:${start ?? ""}`)
    .sort()
    .join("\n");
}
