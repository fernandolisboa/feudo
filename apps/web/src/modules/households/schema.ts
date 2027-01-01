import { date, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { member, organization } from "../auth/schema.ts";

export const householdSettings = pgTable("household_settings", {
  householdId: text("household_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  timeZone: text("time_zone").notNull(),
  reserveMultiple: integer("reserve_multiple").notNull(),
  analysisStart: date("analysis_start", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// Household-scoped (ADR-0001): a member's own start of calculations, in place
// of the household's. No row means the member follows the household's.
export const memberAnalysisStart = pgTable(
  "member_analysis_start",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    analysisStart: date("analysis_start", { mode: "string" }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "member_analysis_start_pk",
      columns: [table.householdId, table.memberId],
    }),
    index("member_analysis_start_memberId_idx").on(table.memberId),
  ],
);
