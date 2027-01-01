import { calculationStarts, type CalculationStarts } from "@feudo/core";

import {
  getHouseholdSettings,
  listMemberAnalysisStarts,
  type HouseholdScope,
} from "@/modules/households";
import type { Database } from "@/platform/db/client";

import { readAccountPeople } from "./account-people";

export type HouseholdStarts = CalculationStarts & {
  // Names of the people who have an account here, for the screens only.
  names: ReadonlyMap<string, string>;
};

export async function readCalculationStarts(
  db: Database,
  scope: HouseholdScope,
): Promise<HouseholdStarts> {
  const [settings, ownStarts, accounts] = await Promise.all([
    getHouseholdSettings(scope, db),
    listMemberAnalysisStarts(scope, db),
    readAccountPeople(db, scope),
  ]);
  return {
    ...calculationStarts({
      householdStart: settings?.analysisStart ?? null,
      ownStarts: new Map(ownStarts.map((own) => [own.userId, own.analysisStart])),
      accounts: accounts.map((account) => ({
        id: account.accountId,
        peopleIds: account.people.map((person) => person.userId),
      })),
    }),
    names: new Map(
      accounts.flatMap((account) =>
        account.people.map((person) => [person.userId, person.name] as const),
      ),
    ),
  };
}
