import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";

import type { AnalysisInput, AnalysisOutput } from "@feudo/core";

import { organization } from "@/modules/auth/schema";
import { householdIsNotPendingDeletion, type HouseholdScope } from "@/modules/households";
import { bankAccount } from "@/modules/sync/schema";

import type { Database, DatabaseOrTransaction } from "@/platform/db/client";
import { countsAgainstQuotas, type AccountFailureCap } from "./account-failure-cap";
import { ACCOUNT_FAILURES } from "./ai-client";
import { householdAnalysis } from "./schema";

export type AnalysisKind = (typeof householdAnalysis.kind.enumValues)[number];

export type NewAnalysis = {
  period: string;
  localDay: string;
  promptVersion: string;
  requestedModel: string;
  input: AnalysisInput;
  requestedByUserId: string | null;
};

export type AnalysisCompletion = {
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
};

export type StoredAnalysis = {
  id: string;
  kind: AnalysisKind;
  period: string;
  promptVersion: string;
  model: string | null;
  input: unknown;
  output: unknown;
  completedAt: Date | null;
};

export type AnalysisHistoryRow = Pick<
  StoredAnalysis,
  "id" | "kind" | "period" | "model" | "completedAt"
>;

const STORED_COLUMNS = {
  id: householdAnalysis.id,
  kind: householdAnalysis.kind,
  period: householdAnalysis.period,
  promptVersion: householdAnalysis.promptVersion,
  model: householdAnalysis.model,
  input: householdAnalysis.input,
  output: householdAnalysis.output,
  completedAt: householdAnalysis.completedAt,
};

const succeeded = and(
  eq(householdAnalysis.status, "succeeded"),
  isNotNull(householdAnalysis.output),
);

export class AnalysisRepositoryInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalysisRepositoryInvariantError";
  }
}

export type OnDemandReservation =
  | { status: "reserved"; id: string; used: number }
  | { status: "quota_exhausted" | "in_progress" | "key_cooldown" };

// Nothing reads a failed reading's input, so the household's figures do not
// stay in it (ADR-0008).
const NO_INPUT = {};

// Every method is bound to the household taken from the session or from the
// job's own enumeration (ADR-0001): none accepts a household id.
export function createAnalysisRepository(scope: HouseholdScope) {
  const inHousehold = eq(householdAnalysis.householdId, scope.householdId);

  async function countOnDemandOn(db: DatabaseOrTransaction, localDay: string): Promise<number> {
    const [row] = await db
      .select({ total: count() })
      .from(householdAnalysis)
      .where(
        and(
          inHousehold,
          eq(householdAnalysis.kind, "on_demand"),
          eq(householdAnalysis.localDay, localDay),
          countsAgainstQuotas(householdAnalysis.failureReason),
        ),
      );
    return row?.total ?? 0;
  }

  async function hasRunningSince(db: DatabaseOrTransaction, since: Date): Promise<boolean> {
    const rows = await db
      .select({ id: householdAnalysis.id })
      .from(householdAnalysis)
      .where(
        and(
          inHousehold,
          eq(householdAnalysis.status, "running"),
          gte(householdAnalysis.createdAt, since),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async function countAccountFailuresSince(
    db: DatabaseOrTransaction,
    since: Date,
  ): Promise<number> {
    const [row] = await db
      .select({ total: count() })
      .from(householdAnalysis)
      .where(
        and(
          inHousehold,
          eq(householdAnalysis.kind, "on_demand"),
          inArray(householdAnalysis.failureReason, [...ACCOUNT_FAILURES]),
          gte(householdAnalysis.createdAt, since),
        ),
      );
    return row?.total ?? 0;
  }

  // A reading still "running" past `staleBefore` belongs to a function that
  // died mid-call; it must not block the household forever.
  async function abandonStale(db: DatabaseOrTransaction, staleBefore: Date): Promise<void> {
    await db
      .update(householdAnalysis)
      .set({
        status: "failed",
        failureReason: "abandoned",
        input: NO_INPUT,
        completedAt: new Date(),
      })
      .where(
        and(
          inHousehold,
          eq(householdAnalysis.status, "running"),
          lt(householdAnalysis.createdAt, staleBefore),
        ),
      );
  }

  async function insert(
    db: DatabaseOrTransaction,
    kind: AnalysisKind,
    row: NewAnalysis,
  ): Promise<string> {
    const [inserted] = await db
      .insert(householdAnalysis)
      .values({ householdId: scope.householdId, kind, ...row })
      .returning({ id: householdAnalysis.id });
    if (!inserted) {
      throw new AnalysisRepositoryInvariantError("household_analysis insert returned no row");
    }
    return inserted.id;
  }

  return {
    countOnDemandOn,
    countAccountFailuresSince,
    hasRunningSince,

    async latestSucceeded(db: Database): Promise<StoredAnalysis | null> {
      const [row] = await db
        .select(STORED_COLUMNS)
        .from(householdAnalysis)
        .where(and(inHousehold, succeeded))
        .orderBy(desc(householdAnalysis.completedAt))
        .limit(1);
      return row ?? null;
    },

    // What Nosso banco shows: a later reading that had no bank to choose
    // from must not hide the choice before it.
    async latestSucceededWithChoice(db: Database): Promise<StoredAnalysis | null> {
      const [row] = await db
        .select(STORED_COLUMNS)
        .from(householdAnalysis)
        .where(
          and(
            inHousehold,
            succeeded,
            sql`jsonb_typeof(${householdAnalysis.output} -> 'bankChoice') = 'object'`,
          ),
        )
        .orderBy(desc(householdAnalysis.completedAt))
        .limit(1);
      return row ?? null;
    },

    async findSucceeded(db: Database, id: string): Promise<StoredAnalysis | null> {
      const [row] = await db
        .select(STORED_COLUMNS)
        .from(householdAnalysis)
        .where(and(inHousehold, succeeded, eq(householdAnalysis.id, id)))
        .limit(1);
      return row ?? null;
    },

    async listSucceeded(db: Database, limit: number): Promise<AnalysisHistoryRow[]> {
      return db
        .select({
          id: householdAnalysis.id,
          kind: householdAnalysis.kind,
          period: householdAnalysis.period,
          model: householdAnalysis.model,
          completedAt: householdAnalysis.completedAt,
        })
        .from(householdAnalysis)
        .where(and(inHousehold, succeeded))
        .orderBy(desc(householdAnalysis.completedAt))
        .limit(limit);
    },

    // Counting and inserting under a lock on the household's own row, the
    // way the manual sync quota does, so two members pressing the button
    // together cannot both read "two used" and both start a third, nor start
    // two readings at once.
    async reserveOnDemand(
      db: Database,
      input: {
        row: NewAnalysis;
        limit: number;
        staleBefore: Date;
        accountFailures: AccountFailureCap;
      },
    ): Promise<OnDemandReservation> {
      return db.transaction(async (tx) => {
        await tx
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, scope.householdId))
          .for("no key update");
        await abandonStale(tx, input.staleBefore);
        if (await hasRunningSince(tx, input.staleBefore)) {
          return { status: "in_progress" };
        }
        const used = await countOnDemandOn(tx, input.row.localDay);
        if (used >= input.limit) {
          return { status: "quota_exhausted" };
        }
        if (
          (await countAccountFailuresSince(tx, input.accountFailures.since)) >=
          input.accountFailures.limit
        ) {
          return { status: "key_cooldown" };
        }
        const id = await insert(tx, "on_demand", input.row);
        return { status: "reserved", id, used: used + 1 };
      });
    },

    // Returns null when this period already has a monthly reading running or
    // done, or has failed `maxFailures` times; the partial unique index
    // (schema.ts) is the real guard against two concurrent runs.
    async startMonthly(
      db: Database,
      input: { row: NewAnalysis; maxFailures: number; staleBefore: Date },
    ): Promise<string | null> {
      return db.transaction(async (tx) => {
        await abandonStale(tx, input.staleBefore);
        const [failures] = await tx
          .select({ total: count() })
          .from(householdAnalysis)
          .where(
            and(
              inHousehold,
              eq(householdAnalysis.kind, "monthly"),
              eq(householdAnalysis.period, input.row.period),
              eq(householdAnalysis.status, "failed"),
              countsAgainstQuotas(householdAnalysis.failureReason),
            ),
          );
        if ((failures?.total ?? 0) >= input.maxFailures) {
          return null;
        }
        const [inserted] = await tx
          .insert(householdAnalysis)
          .values({ householdId: scope.householdId, kind: "monthly", ...input.row })
          .onConflictDoNothing()
          .returning({ id: householdAnalysis.id });
        return inserted?.id ?? null;
      });
    },

    async succeed(
      db: Database,
      id: string,
      result: AnalysisCompletion & { output: AnalysisOutput },
    ): Promise<void> {
      await db
        .update(householdAnalysis)
        .set({ status: "succeeded", completedAt: new Date(), ...result })
        .where(
          and(inHousehold, eq(householdAnalysis.id, id), eq(householdAnalysis.status, "running")),
        );
    },

    async fail(
      db: Database,
      id: string,
      result: AnalysisCompletion & { failureReason: string },
    ): Promise<void> {
      await db
        .update(householdAnalysis)
        .set({ status: "failed", input: NO_INPUT, completedAt: new Date(), ...result })
        .where(
          and(inHousehold, eq(householdAnalysis.id, id), eq(householdAnalysis.status, "running")),
        );
    },
  };
}

// Job-only, across households: the refusals of a household's own key only
// count for an hour.
export async function deleteAccountFailuresOlderThan(
  db: DatabaseOrTransaction,
  olderThan: Date,
): Promise<number> {
  const deleted = await db
    .delete(householdAnalysis)
    .where(
      and(
        eq(householdAnalysis.status, "failed"),
        inArray(householdAnalysis.failureReason, [...ACCOUNT_FAILURES]),
        lt(householdAnalysis.createdAt, olderThan),
      ),
    )
    .returning({ id: householdAnalysis.id });
  return deleted.length;
}

// Job-only enumeration (ADR-0001, amended 2026-10-01): the monthly cron is
// the one caller that walks every household, and only those with at least
// one bank account have anything to read. A household whose deletion is
// pending is hidden from its members, so it gets no reading either.
export async function listHouseholdsWithAccounts(db: Database): Promise<HouseholdScope[]> {
  const rows = await db
    .selectDistinct({ householdId: bankAccount.householdId })
    .from(bankAccount)
    .innerJoin(organization, eq(organization.id, bankAccount.householdId))
    .where(householdIsNotPendingDeletion())
    .orderBy(asc(bankAccount.householdId));
  return rows.flatMap((row) =>
    row.householdId === null ? [] : [{ householdId: row.householdId }],
  );
}
