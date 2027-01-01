import { calculationStarts } from "@feudo/core";

import type { HouseholdStarts } from "../calculation-starts";

// One start for everyone, as a household with no date of anyone's own has.
export function householdStarts(householdStart: string | null = null): HouseholdStarts {
  return {
    ...calculationStarts({ householdStart, ownStarts: new Map(), accounts: [] }),
    names: new Map(),
  };
}
