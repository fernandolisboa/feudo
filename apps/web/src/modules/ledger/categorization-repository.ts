import { isNull, and, eq, exists, sql } from "drizzle-orm";

import {
  isProductCategoryId,
  isProductSubcategoryId,
  productSubcategory,
  type CategorizationRule,
  type HouseholdSubcategory,
  type Kind,
  type ProductCategoryId,
  type ProductSubcategoryId,
  type RuleAmount,
  type SubcategoryRef,
  type TransactionDirection,
} from "@feudo/core";

import { bankAccount, bankTransaction } from "@/modules/sync/schema";
import { hasSqlState } from "@/platform/db/sql-state";

import {
  categorizationDeferral,
  categorizationRule,
  fixedSuggestionDismissal,
  householdSubcategory,
  internalTransferMark,
  subcategoryKindOverride,
  transactionCategorization,
} from "./schema";

import type { HouseholdScope } from "@/modules/households";
import type { DatabaseOrTransaction } from "@/platform/db/client";

// categorization-service.ts sets a manual choice and saves a rule in one
// transaction, so every method here runs against either handle.
type Database = DatabaseOrTransaction;

const POSTGRES_UNIQUE_VIOLATION = "23505";
const POSTGRES_FOREIGN_KEY_VIOLATION = "23503";

function subcategoryTargetColumns(subcategory: SubcategoryRef): {
  productSubcategoryId: string | null;
  householdSubcategoryId: string | null;
} {
  return subcategory.type === "product"
    ? { productSubcategoryId: subcategory.id, householdSubcategoryId: null }
    : { productSubcategoryId: null, householdSubcategoryId: subcategory.id };
}

// transaction_categorization has no household_id of its own (it travels with
// the account, ADR-0001): a household ref names its owning household in
// subcategoryHouseholdId, purely so the composite foreign key can validate it
// against household_subcategory. Only the writer's own household ever goes
// in that column, since ownsTarget already refused any other household's id.
function transactionCategorizationTargetColumns(
  subcategory: SubcategoryRef,
  householdId: string,
): {
  productSubcategoryId: string | null;
  householdSubcategoryId: string | null;
  subcategoryHouseholdId: string | null;
} {
  return subcategory.type === "product"
    ? {
        productSubcategoryId: subcategory.id,
        householdSubcategoryId: null,
        subcategoryHouseholdId: null,
      }
    : {
        productSubcategoryId: null,
        householdSubcategoryId: subcategory.id,
        subcategoryHouseholdId: householdId,
      };
}

export function subcategoryRefFrom(
  productSubcategoryId: string | null,
  householdSubcategoryId: string | null,
): SubcategoryRef | null {
  if (householdSubcategoryId) {
    return { type: "household", id: householdSubcategoryId };
  }
  if (productSubcategoryId && isProductSubcategoryId(productSubcategoryId)) {
    return { type: "product", id: productSubcategoryId };
  }
  return null;
}

// A manual choice travels with the transaction's account (ADR-0001), but a
// household ref only resolves while the reading household is the one that
// pointed it there; once the account moves elsewhere, the destination's own
// rules and defaults take over instead (schema.ts's why-comment on the
// table). A product ref has no owner and resolves for whoever reads it.
export function manualSubcategoryRefFrom(
  productSubcategoryId: string | null,
  householdSubcategoryId: string | null,
  subcategoryHouseholdId: string | null,
  viewerHouseholdId: string,
): SubcategoryRef | null {
  if (productSubcategoryId && isProductSubcategoryId(productSubcategoryId)) {
    return { type: "product", id: productSubcategoryId };
  }
  if (householdSubcategoryId && subcategoryHouseholdId === viewerHouseholdId) {
    return { type: "household", id: householdSubcategoryId };
  }
  return null;
}

export type AddHouseholdSubcategoryInput = {
  categoryId: ProductCategoryId;
  name: string;
  kind: Kind;
};
export type AddHouseholdSubcategoryResult = { status: "ok"; id: string } | { status: "duplicate" };

export type SaveRuleInput = {
  pattern: string;
  direction: TransactionDirection | null;
  amount: RuleAmount | null;
  subcategory: SubcategoryRef;
};
export type SaveRuleResult = "ok" | "not_found";

// Household-scoped (ADR-0001): every query below is filtered by
// scope.householdId, and no method accepts a household id. The composite
// foreign keys on categorization_rule and transaction_categorization
// (schema.ts) already refuse a household ref that isn't this household's
// own household_subcategory; this repository turns that database refusal
// into "not_found" instead of letting the constraint violation escape.
export function createCategorizationRepository(scope: HouseholdScope) {
  // Shared by every check keyed on a transaction id (ownsTransaction,
  // clearManual, clearTransferMark, setTransferMark's INSERT…SELECT): a
  // manual choice or a mark carries no household id of its own, so the only
  // way to tell whether a transaction is currently this household's is to
  // join back to its account and filter on this household. One predicate,
  // reused everywhere a query needs to prove a transaction is in scope.
  function scopedToHousehold(transactionId: string) {
    return and(
      eq(bankTransaction.id, transactionId),
      eq(bankAccount.householdId, scope.householdId),
      isNull(bankTransaction.removedAt),
    );
  }

  // A plain existence check, reused as-is or wrapped in exists() for a
  // delete's WHERE clause.
  function scopedTransactionQuery(db: Database, transactionId: string) {
    return db
      .select({ id: bankTransaction.id })
      .from(bankTransaction)
      .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
      .where(scopedToHousehold(transactionId));
  }

  async function ownsTransaction(db: Database, transactionId: string): Promise<boolean> {
    const rows = await scopedTransactionQuery(db, transactionId).limit(1);
    return rows.length > 0;
  }

  // Checked before writing rather than left to the composite foreign key
  // alone: inside categorization-service's transaction a constraint error
  // would abort the whole transaction, so the refusal must come first.
  async function ownsTarget(db: Database, subcategory: SubcategoryRef): Promise<boolean> {
    if (subcategory.type === "product") {
      return true;
    }
    const rows = await db
      .select({ id: householdSubcategory.id })
      .from(householdSubcategory)
      .where(
        and(
          eq(householdSubcategory.id, subcategory.id),
          eq(householdSubcategory.householdId, scope.householdId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  return {
    async listHouseholdSubcategories(db: Database): Promise<HouseholdSubcategory[]> {
      const rows = await db
        .select({
          id: householdSubcategory.id,
          categoryId: householdSubcategory.categoryId,
          name: householdSubcategory.name,
          kind: householdSubcategory.kind,
        })
        .from(householdSubcategory)
        .where(eq(householdSubcategory.householdId, scope.householdId))
        .orderBy(householdSubcategory.categoryId, householdSubcategory.name);
      return rows.filter((row): row is typeof row & { categoryId: ProductCategoryId } =>
        isProductCategoryId(row.categoryId),
      );
    },

    async addHouseholdSubcategory(
      db: Database,
      input: AddHouseholdSubcategoryInput,
    ): Promise<AddHouseholdSubcategoryResult> {
      try {
        const [row] = await db
          .insert(householdSubcategory)
          .values({ householdId: scope.householdId, ...input })
          .returning({ id: householdSubcategory.id });
        if (!row) {
          throw new Error("household_subcategory insert returned no row");
        }
        return { status: "ok", id: row.id };
      } catch (error) {
        if (hasSqlState(error, POSTGRES_UNIQUE_VIOLATION)) {
          return { status: "duplicate" };
        }
        throw error;
      }
    },

    async listKindOverrides(db: Database): Promise<Map<ProductSubcategoryId, Kind>> {
      const rows = await db
        .select({
          productSubcategoryId: subcategoryKindOverride.productSubcategoryId,
          kind: subcategoryKindOverride.kind,
        })
        .from(subcategoryKindOverride)
        .where(eq(subcategoryKindOverride.householdId, scope.householdId));
      const overrides = new Map<ProductSubcategoryId, Kind>();
      for (const row of rows) {
        if (isProductSubcategoryId(row.productSubcategoryId)) {
          overrides.set(row.productSubcategoryId, row.kind);
        }
      }
      return overrides;
    },

    async setKind(db: Database, ref: SubcategoryRef, kind: Kind): Promise<"ok" | "not_found"> {
      if (ref.type === "product") {
        if (productSubcategory(ref.id).kind === kind) {
          await db
            .delete(subcategoryKindOverride)
            .where(
              and(
                eq(subcategoryKindOverride.householdId, scope.householdId),
                eq(subcategoryKindOverride.productSubcategoryId, ref.id),
              ),
            );
          return "ok";
        }
        await db
          .insert(subcategoryKindOverride)
          .values({ householdId: scope.householdId, productSubcategoryId: ref.id, kind })
          .onConflictDoUpdate({
            target: [
              subcategoryKindOverride.householdId,
              subcategoryKindOverride.productSubcategoryId,
            ],
            set: { kind },
          });
        return "ok";
      }

      const updated = await db
        .update(householdSubcategory)
        .set({ kind })
        .where(
          and(
            eq(householdSubcategory.id, ref.id),
            eq(householdSubcategory.householdId, scope.householdId),
          ),
        )
        .returning({ id: householdSubcategory.id });
      return updated.length > 0 ? "ok" : "not_found";
    },

    async absoluteAmountOf(db: Database, transactionId: string): Promise<RuleAmount | null> {
      const [row] = await db
        .select({
          amountCentavos: bankTransaction.amountCentavos,
          currency: bankTransaction.currency,
        })
        .from(bankTransaction)
        .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
        .where(scopedToHousehold(transactionId))
        .limit(1);
      return row ? { amountCentavos: Math.abs(row.amountCentavos), currency: row.currency } : null;
    },

    async listRules(db: Database): Promise<CategorizationRule[]> {
      const rows = await db
        .select({
          id: categorizationRule.id,
          pattern: categorizationRule.pattern,
          direction: categorizationRule.direction,
          amountCentavos: categorizationRule.amountCentavos,
          amountCurrency: categorizationRule.amountCurrency,
          productSubcategoryId: categorizationRule.productSubcategoryId,
          householdSubcategoryId: categorizationRule.householdSubcategoryId,
          createdAt: categorizationRule.createdAt,
        })
        .from(categorizationRule)
        .where(eq(categorizationRule.householdId, scope.householdId));

      const rules: CategorizationRule[] = [];
      for (const row of rows) {
        const subcategory = subcategoryRefFrom(
          row.productSubcategoryId,
          row.householdSubcategoryId,
        );
        if (!subcategory) {
          continue;
        }
        rules.push({
          id: row.id,
          pattern: row.pattern,
          direction: row.direction,
          amount:
            row.amountCentavos !== null && row.amountCurrency !== null
              ? { amountCentavos: row.amountCentavos, currency: row.amountCurrency }
              : null,
          subcategory,
          createdAt: row.createdAt,
        });
      }
      return rules;
    },

    async saveRule(db: Database, input: SaveRuleInput, userId: string): Promise<SaveRuleResult> {
      if (!(await ownsTarget(db, input.subcategory))) {
        return "not_found";
      }
      const target = subcategoryTargetColumns(input.subcategory);
      try {
        await db
          .insert(categorizationRule)
          .values({
            householdId: scope.householdId,
            pattern: input.pattern,
            direction: input.direction,
            amountCentavos: input.amount?.amountCentavos ?? null,
            amountCurrency: input.amount?.currency ?? null,
            createdByUserId: userId,
            ...target,
          })
          .onConflictDoUpdate({
            target: [
              categorizationRule.householdId,
              categorizationRule.pattern,
              categorizationRule.direction,
              categorizationRule.amountCentavos,
              categorizationRule.amountCurrency,
            ],
            set: { createdByUserId: userId, createdAt: new Date(), ...target },
          });
        return "ok";
      } catch (error) {
        if (hasSqlState(error, POSTGRES_FOREIGN_KEY_VIOLATION)) {
          return "not_found";
        }
        throw error;
      }
    },

    async deleteRule(db: Database, ruleId: string): Promise<"ok" | "not_found"> {
      const deleted = await db
        .delete(categorizationRule)
        .where(
          and(
            eq(categorizationRule.id, ruleId),
            eq(categorizationRule.householdId, scope.householdId),
          ),
        )
        .returning({ id: categorizationRule.id });
      return deleted.length > 0 ? "ok" : "not_found";
    },

    async listFixedSuggestionDismissals(db: Database): Promise<SubcategoryRef[]> {
      const rows = await db
        .select({
          productSubcategoryId: fixedSuggestionDismissal.productSubcategoryId,
          householdSubcategoryId: fixedSuggestionDismissal.householdSubcategoryId,
        })
        .from(fixedSuggestionDismissal)
        .where(eq(fixedSuggestionDismissal.householdId, scope.householdId));
      return rows.flatMap((row) => {
        const ref = subcategoryRefFrom(row.productSubcategoryId, row.householdSubcategoryId);
        return ref ? [ref] : [];
      });
    },

    async dismissFixedSuggestion(
      db: Database,
      subcategory: SubcategoryRef,
    ): Promise<"ok" | "not_found"> {
      if (!(await ownsTarget(db, subcategory))) {
        return "not_found";
      }
      await db
        .insert(fixedSuggestionDismissal)
        .values({ householdId: scope.householdId, ...subcategoryTargetColumns(subcategory) })
        .onConflictDoNothing();
      return "ok";
    },

    async setManual(
      db: Database,
      transactionId: string,
      subcategory: SubcategoryRef,
      userId: string,
    ): Promise<"ok" | "not_found"> {
      if (!(await ownsTransaction(db, transactionId)) || !(await ownsTarget(db, subcategory))) {
        return "not_found";
      }

      // The write repeats the tenancy predicate (INSERT ... SELECT, columns in
      // schema order as in setTransferMark below): an account moved to another
      // household between the check above and this insert must not receive a
      // choice no member of its new household made (#13).
      const target = transactionCategorizationTargetColumns(subcategory, scope.householdId);
      const values = db
        .select({
          transactionId: sql<string>`${transactionId}::text`.as("transaction_id"),
          productSubcategoryId: sql<string | null>`${target.productSubcategoryId}::text`.as(
            "product_subcategory_id",
          ),
          householdSubcategoryId: sql<string | null>`${target.householdSubcategoryId}::text`.as(
            "household_subcategory_id",
          ),
          subcategoryHouseholdId: sql<string | null>`${target.subcategoryHouseholdId}::text`.as(
            "subcategory_household_id",
          ),
          categorizedByUserId: sql<string>`${userId}::text`.as("categorized_by_user_id"),
          categorizedAt: sql<Date>`now()`.as("categorized_at"),
        })
        .from(bankTransaction)
        .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
        .where(scopedToHousehold(transactionId))
        .limit(1);
      try {
        const written = await db
          .insert(transactionCategorization)
          .select(values)
          .onConflictDoUpdate({
            target: [transactionCategorization.transactionId],
            set: { categorizedByUserId: userId, categorizedAt: sql`now()`, ...target },
          })
          .returning({ transactionId: transactionCategorization.transactionId });
        return written.length > 0 ? "ok" : "not_found";
      } catch (error) {
        if (hasSqlState(error, POSTGRES_FOREIGN_KEY_VIOLATION)) {
          return "not_found";
        }
        throw error;
      }
    },

    // Deletes only when the transaction's account is currently assigned to
    // this household (same check as setManual): the row itself carries no
    // household id to filter on, since the manual choice travels with the
    // account rather than staying with the household that made it.
    async clearManual(db: Database, transactionId: string): Promise<"ok" | "not_found"> {
      const deleted = await db
        .delete(transactionCategorization)
        .where(
          and(
            eq(transactionCategorization.transactionId, transactionId),
            exists(scopedTransactionQuery(db, transactionId)),
          ),
        )
        .returning({ transactionId: transactionCategorization.transactionId });
      return deleted.length > 0 ? "ok" : "not_found";
    },

    // The selection lists internal_transfer_mark's columns in schema order
    // (schema.ts): drizzle's insert().select() sends an INSERT ... SELECT to
    // Postgres, which assigns select-list positions to the target table's
    // columns positionally, not by alias.
    async setTransferMark(
      db: Database,
      transactionId: string,
      value: boolean,
      userId: string,
    ): Promise<"ok" | "not_found"> {
      const values = db
        .select({
          transactionId: sql<string>`${transactionId}::text`.as("transaction_id"),
          isInternalTransfer: sql<boolean>`${value}::boolean`.as("is_internal_transfer"),
          markedByUserId: sql<string>`${userId}::text`.as("marked_by_user_id"),
          markedAt: sql<Date>`now()`.as("marked_at"),
        })
        .from(bankTransaction)
        .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
        .where(scopedToHousehold(transactionId))
        .limit(1);

      const written = await db
        .insert(internalTransferMark)
        .select(values)
        .onConflictDoUpdate({
          target: [internalTransferMark.transactionId],
          set: { isInternalTransfer: value, markedByUserId: userId, markedAt: sql`now()` },
        })
        .returning({ transactionId: internalTransferMark.transactionId });
      return written.length > 0 ? "ok" : "not_found";
    },

    // Idempotent within scope (design contract's #16 review, item 6): "ok"
    // whether or not a mark existed, since the outcome a caller cares about
    // ("this transaction now has no mark") already holds either way; only a
    // transaction outside this household refuses with "not_found". The
    // preliminary scope read only picks the return value; the delete itself
    // repeats the tenancy predicate via exists(), so an account moved out of
    // this household between the two queries still refuses the delete
    // instead of racing it.
    async clearTransferMark(db: Database, transactionId: string): Promise<"ok" | "not_found"> {
      const inScope = await scopedTransactionQuery(db, transactionId).limit(1);
      if (inScope.length === 0) {
        return "not_found";
      }
      await db
        .delete(internalTransferMark)
        .where(
          and(
            eq(internalTransferMark.transactionId, transactionId),
            exists(scopedTransactionQuery(db, transactionId)),
          ),
        );
      return "ok";
    },

    // Columns in schema order, for the same INSERT ... SELECT reason as
    // setTransferMark. Deferring again only moves deferred_at forward.
    async defer(db: Database, transactionId: string): Promise<"ok" | "not_found"> {
      const values = db
        .select({
          householdId: sql<string>`${scope.householdId}::text`.as("household_id"),
          transactionId: sql<string>`${transactionId}::text`.as("transaction_id"),
          deferredAt: sql<Date>`now()`.as("deferred_at"),
        })
        .from(bankTransaction)
        .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
        .where(scopedToHousehold(transactionId))
        .limit(1);

      const written = await db
        .insert(categorizationDeferral)
        .select(values)
        .onConflictDoUpdate({
          target: [categorizationDeferral.householdId, categorizationDeferral.transactionId],
          set: { deferredAt: sql`now()` },
        })
        .returning({ transactionId: categorizationDeferral.transactionId });
      return written.length > 0 ? "ok" : "not_found";
    },

    async listDeferredTransactionIds(db: Database): Promise<Set<string>> {
      const rows = await db
        .select({ transactionId: categorizationDeferral.transactionId })
        .from(categorizationDeferral)
        .innerJoin(bankTransaction, eq(bankTransaction.id, categorizationDeferral.transactionId))
        .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
        .where(
          and(
            eq(categorizationDeferral.householdId, scope.householdId),
            eq(bankAccount.householdId, scope.householdId),
            isNull(bankTransaction.removedAt),
          ),
        );
      return new Set(rows.map((row) => row.transactionId));
    },
  };
}

export type CategorizationRepository = ReturnType<typeof createCategorizationRepository>;
