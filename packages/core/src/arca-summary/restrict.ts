import type { ArcaPosition, ArcaSummary } from "./schema";

export type ArcaSummaryAllowed = {
  cash: boolean;
  investments: boolean;
  incomes: boolean;
  names: boolean;
};

function isAllowed(position: ArcaPosition, allowed: ArcaSummaryAllowed): boolean {
  switch (position.kind) {
    case "cash":
      return allowed.cash;
    case "investment":
      return allowed.investments;
  }
}

// Positions arrive in the order of their names, so keeping that order would
// say something about the names being hidden.
function withoutNames(positions: readonly ArcaPosition[]): ArcaPosition[] {
  return positions
    .map((position) => ({ ...position, institution: null, name: null }))
    .sort((a, b) => a.reference.localeCompare(b.reference));
}

export function restrictArcaSummary(
  summary: ArcaSummary,
  allowed: ArcaSummaryAllowed,
): ArcaSummary {
  const positions = summary.positions.filter((position) => isAllowed(position, allowed));
  return {
    ...summary,
    positions: allowed.names ? positions : withoutNames(positions),
    incomes: allowed.incomes ? summary.incomes : [],
  };
}
