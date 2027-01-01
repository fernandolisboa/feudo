import {
  earliestStart,
  firstCompleteMonth,
  formatYearMonth,
  reportedStart,
  shiftYearMonth,
} from "@feudo/core";

import { recordFinancialDataAccess } from "@/modules/audit";
import { getBankChoiceContext, type BankChoiceContext } from "@/modules/banking-intel";
import { householdScope, type HouseholdSession } from "@/modules/households";
import { countUncategorizedTransactions } from "@/modules/ledger";
import { listMembersWithoutAccounts } from "@/modules/sync";

import { ROUTES } from "@/lib/routes";
import { getDb } from "@/platform/db/client";
import { bankChoiceStaleReasons } from "./bank-choice-stale";
import {
  bankChoiceDetailView,
  choiceHeadline,
  type BankChoiceDetailView,
  type BankLinkView,
} from "./bank-choice-view";
import {
  generatedAt,
  householdContext,
  inputsUsed,
  modelName,
  parseStored,
  quotaState,
  readingTitle,
  type InputUsed,
  type QuotaState,
} from "./page-props";
import { READING_PARAM } from "./paths";
import type { StoredAnalysis } from "./repository";
import {
  hasCompleteMonth,
  householdClock,
  isAnalysisEnabled,
  type HouseholdClock,
} from "./service";
import { t } from "./strings";

export type ReadyBankChoice = {
  status: "ready";
  choice: BankChoiceDetailView;
  inputsUsed: InputUsed[];
  meta: string[];
  readingHref: string;
  stale: string[];
  quota: QuotaState;
};

export type BankChoiceState =
  | { status: "no_accounts" }
  | { status: "no_option" }
  | { status: "analyst_off" }
  | { status: "too_little_data"; fromMonthLabel: string }
  | ReadyBankChoice
  | {
      status: "not_yet";
      droppedBank: Pick<BankLinkView, "name" | "article"> | null;
      quota: QuotaState;
    };

export type BankChoicePageProps = {
  headline: string;
  profileTiles: BankChoiceContext["profileTiles"];
  unrecognizedNotice: string | null;
  state: BankChoiceState;
};

export type BankChoicePendingProps = {
  uncategorized: number;
  membersWithoutAccount: { userId: string; name: string; isViewer: boolean }[];
  unrecognizedNotice: string | null;
};

type NewestChoice = {
  row: StoredAnalysis;
  parsed: NonNullable<ReturnType<typeof parseStored>>;
};

function newestChoice(row: StoredAnalysis | null): NewestChoice | null {
  if (row === null) return null;
  const parsed = parseStored(row);
  return parsed === null ? null : { row, parsed };
}

async function choiceState(
  session: HouseholdSession,
  context: BankChoiceContext,
  clock: HouseholdClock,
  now: Date,
): Promise<BankChoiceState> {
  if (!context.hasAccounts) return { status: "no_accounts" };
  if (context.options.length === 0) return { status: "no_option" };
  if (!(await isAnalysisEnabled(session))) return { status: "analyst_off" };
  const earliest = earliestStart(clock.starts);
  if (earliest !== null && !hasCompleteMonth(clock)) {
    return {
      status: "too_little_data",
      fromMonthLabel: formatYearMonth(firstCompleteMonth(earliest)),
    };
  }
  const household = await householdContext(session);
  const [latest, quota] = await Promise.all([
    household.repository.latestSucceededWithChoice(household.db),
    quotaState(household, now),
  ]);
  const newest = newestChoice(latest);
  const choice = newest?.parsed.output.bankChoice;
  if (!newest || !choice) return { status: "not_yet", droppedBank: null, quota };
  const { row, parsed } = newest;
  const view = bankChoiceDetailView(parsed.input, choice);
  const optionIds = context.options.map((option) => option.id);
  if (!optionIds.includes(choice.bank)) {
    return { status: "not_yet", droppedBank: view.bank, quota };
  }
  const name = modelName(row.model);
  return {
    status: "ready",
    choice: view,
    inputsUsed: inputsUsed(parsed.input, choice.citedKeys),
    meta: [
      readingTitle(row),
      ...generatedAt(row.completedAt, household.timeZone),
      ...(name === null ? [] : [name]),
    ],
    readingHref: `${ROUTES.analyses}?${READING_PARAM}=${encodeURIComponent(row.id)}`,
    stale: bankChoiceStaleReasons(
      {
        month: row.period,
        optionIds: (parsed.input.bankOptions ?? []).map((option) => option.id),
        banksInUse: parsed.input.banksInUse?.map((bank) => bank.id),
        facts: parsed.input.facts,
      },
      {
        month: clock.analysedMonth,
        optionIds,
        banksInUse: context.banksInUse.map((bank) => bank.id),
        facts: context.facts,
        analysisStart: reportedStart(clock.starts, shiftYearMonth(clock.analysedMonth, 1)).start,
      },
    ),
    quota,
  };
}

// What "/" shows. No page view calls the model: the choice is the newest
// stored reading's. The access is recorded once, after the reads (ADR-0008).
export async function getBankChoicePageProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<BankChoicePageProps> {
  const scope = householdScope(session);
  const [context, clock] = await Promise.all([
    getBankChoiceContext(scope, now),
    householdClock(getDb(), scope, now),
  ]);
  const state = await choiceState(session, context, clock, now);
  await recordFinancialDataAccess(session, "banks");
  return {
    headline:
      state.status === "ready"
        ? choiceHeadline(state.choice.bank)
        : state.status === "no_accounts"
          ? t.choice.noAccounts
          : context.headline,
    profileTiles: context.profileTiles,
    unrecognizedNotice: context.unrecognizedNotice,
    state,
  };
}

// Member names are for the screen only and never reach the model. The page's
// own read already recorded the access.
export async function getBankChoicePendingProps(
  session: HouseholdSession,
  unrecognizedNotice: string | null,
  now: Date = new Date(),
): Promise<BankChoicePendingProps> {
  const [uncategorized, members] = await Promise.all([
    countUncategorizedTransactions(session, now),
    listMembersWithoutAccounts(householdScope(session), getDb()),
  ]);
  return {
    uncategorized,
    membersWithoutAccount: members.map((member) => ({
      ...member,
      isViewer: member.userId === session.userId,
    })),
    unrecognizedNotice,
  };
}
