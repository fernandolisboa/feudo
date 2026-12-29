import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BANK_PROFILE_CRITERIA,
  DEFAULT_CANDIDATE_COUNT,
  DEFAULT_WEIGHT_LEVELS,
  type WeightLevels,
} from "@feudo/core";

const getCurrentSessionMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  getCurrentSession: getCurrentSessionMock,
}));

import { financialDataAccess } from "@/modules/audit/schema";
import { householdScope, type HouseholdSession } from "@/modules/households";
import { bankConnection } from "@/modules/sync/schema";
import { seedAccount, seedSyncedConnection } from "@/modules/sync/test/seed-synced-connection";
import { joinHousehold, withTwoUsers } from "@/modules/sync/test/with-two-users";

import { initialActionState } from "@/lib/action-state";
import type { Database } from "@/platform/db/client";
import {
  resetCriteriaWeightsAction,
  resolveAccountTypeOverrideAction,
  resolveCriterionOverrideAction,
  saveAccountTypeOverrideAction,
  saveCriterionOverrideAction,
  updateAccountTypeFilterAction,
  updateComparisonSettingsAction,
} from "./actions";
import { getBankDetailPageProps } from "./bank-detail-props";
import { bankAccountTypeOverride, bankCriterionOverride } from "./schema";
import { BANK_PROFILES } from "./bank-profiles";
import { getBanksPageProps, getCriteriaPageProps } from "./page-props";
import { t } from "./strings";

const NOW = new Date("2026-10-02T12:00:00.000Z");

const ONLY_CARDS: WeightLevels = {
  cardBenefits: 5,
  investmentAccess: 0,
  appQuality: 0,
  security: 0,
  fees: 0,
  lockIn: 0,
  publicReviews: 0,
};

function settingsForm(
  levels: WeightLevels,
  overrides: { candidateCount?: number; proConMinDifference?: number } = {},
): FormData {
  const formData = new FormData();
  formData.set("householdId", householdOnScreen);
  for (const criterion of BANK_PROFILE_CRITERIA) {
    formData.set(criterion, String(levels[criterion]));
  }
  formData.set("candidateCount", String(overrides.candidateCount ?? 3));
  formData.set("proConMinDifference", String(overrides.proConMinDifference ?? 10));
  return formData;
}

function accountTypeFilterForm(mei: "optional" | "required"): FormData {
  const formData = new FormData();
  formData.set("householdId", householdOnScreen);
  formData.set("jointInvestment", "optional");
  formData.set("mei", mei);
  return formData;
}

function reviewedAtOf(institutionId: string, criterion: string): string {
  const reviewedAt = BANK_PROFILES.find((profile) => profile.institutionId === institutionId)
    ?.criteria[criterion as keyof (typeof BANK_PROFILES)[number]["criteria"]].reviewedAt;
  if (reviewedAt === undefined) throw new Error(`no profile for ${institutionId}`);
  return reviewedAt;
}

function accountTypeReviewedAtOf(institutionId: string, accountType: string): string {
  const reviewedAt = BANK_PROFILES.find((profile) => profile.institutionId === institutionId)
    ?.accountTypes[accountType as keyof (typeof BANK_PROFILES)[number]["accountTypes"]].reviewedAt;
  if (reviewedAt === undefined) throw new Error(`no profile for ${institutionId}`);
  return reviewedAt;
}

function overrideForm(fields: {
  institutionId: string;
  criterion: string;
  score: string;
}): FormData {
  const formData = new FormData();
  formData.set("householdId", householdOnScreen);
  formData.set("institutionId", fields.institutionId);
  formData.set("criterion", fields.criterion);
  formData.set("seenReviewedAt", reviewedAtOf(fields.institutionId, fields.criterion));
  formData.set("score", fields.score);
  formData.set("note", "Conferido no site do banco.");
  formData.set("sourceUrl", "");
  return formData;
}

function accountTypeOverrideForm(fields: {
  institutionId: string;
  accountType: string;
  offered: boolean;
}): FormData {
  const formData = new FormData();
  formData.set("householdId", householdOnScreen);
  formData.set("institutionId", fields.institutionId);
  formData.set("accountType", fields.accountType);
  formData.set("seenReviewedAt", accountTypeReviewedAtOf(fields.institutionId, fields.accountType));
  formData.set("offered", fields.offered ? "true" : "false");
  formData.set("note", "Conferido no site do banco.");
  formData.set("sourceUrl", "");
  return formData;
}

let householdOnScreen = "";

function signInAs(session: HouseholdSession): void {
  householdOnScreen = session.householdId;
  getCurrentSessionMock.mockResolvedValue(session);
}

async function renameConnection(db: Database, connectionId: string, label: string): Promise<void> {
  await db
    .update(bankConnection)
    .set({ institutionName: label })
    .where(eq(bankConnection.id, connectionId));
}

beforeEach(() => {
  getCurrentSessionMock.mockReset();
});

describe("Bancos server boundary (integration)", () => {
  it("compares with the median bank and uses the product defaults for a household with no accounts", async () => {
    await withTwoUsers(async ({ userA }) => {
      const props = await getBanksPageProps(userA.session, NOW);
      const criteria = await getCriteriaPageProps(userA.session, NOW);

      expect(criteria.weightsAreCustom).toBe(false);
      expect(criteria.accountTypeFilter.mei).toBe("optional");
      expect(props.hasAccounts).toBe(false);
      expect(props.baselineNotice).toBe(t.current.noAccounts);
      expect(props.reviewed.flatMap((row) => row.tags)).not.toContain(t.reviewed.current);
      expect(props.candidates).toHaveLength(DEFAULT_CANDIDATE_COUNT);
      expect(props.candidates.every((candidate) => candidate.review.label.length > 0)).toBe(true);
      expect(props.reviewed.map((row) => row.institutionId)).toEqual(
        expect.arrayContaining(["bradesco", "itau"]),
      );
      expect(props.reviewed).toHaveLength(BANK_PROFILES.length);
    });
  });

  it("sets the candidates against the institutions the household's accounts are connected to", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const scope = householdScope(userA.session);
      const nubank = await seedSyncedConnection(db, userA, { household: scope });
      await renameConnection(db, nubank.connectionId, "Nubank");
      const unnamed = await seedSyncedConnection(db, userA, {
        household: scope,
        itemId: "1a2b3c4d-0000-4000-8000-000000000002",
      });
      await renameConnection(db, unnamed.connectionId, "MeuPluggy");

      const props = await getBanksPageProps(userA.session, NOW);

      expect(
        props.reviewed
          .filter((row) => row.tags.includes(t.reviewed.current))
          .map((row) => row.name),
      ).toEqual(["Nubank"]);
      expect(props.reviewed.find((row) => row.institutionId === "nubank")?.tags).toEqual([
        t.reviewed.current,
      ]);
      expect(props.candidates.map((candidate) => candidate.institutionId)).not.toContain("nubank");
      expect(props.baselineNotice).toBeNull();
      expect(props.unrecognizedNotice).toContain("MeuPluggy");
    });
  });

  it("saves an owner's settings for their own household only and ranks with them", async () => {
    await withTwoUsers(async ({ userA, userB }) => {
      signInAs(userA.session);

      const result = await updateComparisonSettingsAction(
        initialActionState,
        settingsForm(ONLY_CARDS),
      );

      expect(result).toEqual({ status: "success", message: t.saved });
      const propsA = await getCriteriaPageProps(userA.session, NOW);
      expect(propsA.weightsAreCustom).toBe(true);
      expect(propsA.weights.find((entry) => entry.criterion === "cardBenefits")?.level).toBe(5);
      expect((await getBanksPageProps(userA.session, NOW)).candidates[0]?.scoreLabel).toBe("80");
      const propsB = await getCriteriaPageProps(userB.session, NOW);
      expect(propsB.weightsAreCustom).toBe(false);
    });
  });

  it("refuses a set where nothing counts and keeps what was stored", async () => {
    await withTwoUsers(async ({ userA }) => {
      signInAs(userA.session);
      await updateComparisonSettingsAction(initialActionState, settingsForm(ONLY_CARDS));

      const result = await updateComparisonSettingsAction(
        initialActionState,
        settingsForm({ ...ONLY_CARDS, cardBenefits: 0 }),
      );

      expect(result).toEqual({ status: "error", message: t.errors.allZero });
      const props = await getCriteriaPageProps(userA.session, NOW);
      expect(props.weights.find((entry) => entry.criterion === "cardBenefits")?.level).toBe(5);
    });
  });

  it("refuses a member who is not owner or admin, without writing", async () => {
    await withTwoUsers(async ({ db, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA, "member");
      const memberSession = { ...userB.session, householdId: householdA };
      signInAs(memberSession);

      const result = await updateComparisonSettingsAction(
        initialActionState,
        settingsForm(ONLY_CARDS),
      );
      const reset = await resetCriteriaWeightsAction(householdOnScreen);

      expect(result).toEqual({ status: "error", message: t.errors.notAllowed });
      expect(reset).toEqual({ status: "error", message: t.errors.notAllowed });
      const props = await getCriteriaPageProps(memberSession, NOW);
      expect(props.canManage).toBe(false);
      expect(props.weightsAreCustom).toBe(false);
    });
  });

  it("puts the product defaults back on reset", async () => {
    await withTwoUsers(async ({ userA }) => {
      signInAs(userA.session);
      await updateComparisonSettingsAction(initialActionState, settingsForm(ONLY_CARDS));

      const result = await resetCriteriaWeightsAction(householdOnScreen);

      expect(result).toEqual({ status: "success", message: t.resetDone });
      const props = await getCriteriaPageProps(userA.session, NOW);
      expect(props.weightsAreCustom).toBe(false);
    });
  });

  it("gates candidates on the account-type filter without touching the household's weights", async () => {
    await withTwoUsers(async ({ userA, userB }) => {
      signInAs(userA.session);
      await updateComparisonSettingsAction(initialActionState, settingsForm(ONLY_CARDS));

      const result = await updateAccountTypeFilterAction(
        initialActionState,
        accountTypeFilterForm("required"),
      );
      const props = await getBanksPageProps(userA.session, NOW);
      const criteria = await getCriteriaPageProps(userA.session, NOW);

      expect(result).toEqual({ status: "success", message: t.saved });
      expect(criteria.accountTypeFilter).toEqual({
        jointInvestment: "optional",
        mei: "required",
      });
      expect(criteria.weights.find((entry) => entry.criterion === "cardBenefits")?.level).toBe(5);
      for (const candidate of props.candidates) {
        expect(
          props.reviewed.find((row) => row.institutionId === candidate.institutionId)?.unmetLabel,
        ).toBeNull();
      }
      const propsB = await getCriteriaPageProps(userB.session, NOW);
      expect(propsB.accountTypeFilter.mei).toBe("optional");
    });
  });

  it("keeps the household's account-type filter when it saves its weights afterwards", async () => {
    await withTwoUsers(async ({ userA }) => {
      signInAs(userA.session);
      await updateAccountTypeFilterAction(initialActionState, accountTypeFilterForm("required"));

      await updateComparisonSettingsAction(initialActionState, settingsForm(ONLY_CARDS));

      const props = await getCriteriaPageProps(userA.session, NOW);
      expect(props.accountTypeFilter).toEqual({
        jointInvestment: "optional",
        mei: "required",
      });
      expect(props.weights.find((entry) => entry.criterion === "cardBenefits")?.level).toBe(5);
    });
  });

  it("keeps the household's account-type filter after resetting its weights", async () => {
    await withTwoUsers(async ({ userA }) => {
      signInAs(userA.session);
      await updateAccountTypeFilterAction(initialActionState, accountTypeFilterForm("required"));
      await updateComparisonSettingsAction(initialActionState, settingsForm(ONLY_CARDS));

      const result = await resetCriteriaWeightsAction(householdOnScreen);

      expect(result).toEqual({ status: "success", message: t.resetDone });
      const props = await getCriteriaPageProps(userA.session, NOW);
      expect(props.weightsAreCustom).toBe(false);
      expect(props.accountTypeFilter).toEqual({
        jointInvestment: "optional",
        mei: "required",
      });
    });
  });

  it("does not mark the weights as custom when only the account-type filter was ever saved", async () => {
    await withTwoUsers(async ({ userA }) => {
      signInAs(userA.session);

      await updateAccountTypeFilterAction(initialActionState, accountTypeFilterForm("required"));

      const props = await getCriteriaPageProps(userA.session, NOW);
      expect(props.weightsAreCustom).toBe(false);
      expect(props.accountTypeFilter.mei).toBe("required");
      expect(props.weights.find((entry) => entry.criterion === "cardBenefits")?.level).toBe(
        DEFAULT_WEIGHT_LEVELS.cardBenefits,
      );
    });
  });

  it("keeps an owner's account-type correction to their own household and scores with it", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      signInAs(userA.session);

      const result = await saveAccountTypeOverrideAction(
        initialActionState,
        accountTypeOverrideForm({ institutionId: "nubank", accountType: "joint", offered: true }),
      );

      expect(result).toEqual({ status: "success", message: t.accountTypes.saved });
      const detailA = await getBankDetailPageProps(userA.session, "nubank", NOW);
      const jointA = detailA?.accountTypes.find((item) => item.type === "joint");
      expect(jointA?.statusLabel).toBe(t.accountTypes.status.offered);
      expect(jointA?.referenceStatusLabel).toBe(t.accountTypes.status.notOffered);
      expect(jointA?.override?.outdatedHint).toBeNull();
      const detailB = await getBankDetailPageProps(userB.session, "nubank", NOW);
      expect(detailB?.accountTypes.find((item) => item.type === "joint")?.override).toBeNull();

      const [row] = await db.select().from(bankAccountTypeOverride);
      const reference = BANK_PROFILES.find((profile) => profile.institutionId === "nubank");
      expect(row?.baseReviewedAt).toBe(reference?.accountTypes.joint.reviewedAt);
    });
  });

  it("offers a newer reference review and either drops or keeps the household's correction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      signInAs(userA.session);
      await saveCriterionOverrideAction(
        initialActionState,
        overrideForm({ institutionId: "nubank", criterion: "fees", score: "50" }),
      );
      await saveCriterionOverrideAction(
        initialActionState,
        overrideForm({ institutionId: "nubank", criterion: "lockIn", score: "20" }),
      );
      await db.update(bankCriterionOverride).set({ baseReviewedAt: "2026-01-01" });

      const before = await getBankDetailPageProps(userA.session, "nubank", NOW);
      const fees = before?.criteria.find((item) => item.criterion === "fees");
      expect(fees?.override?.outdatedHint).toContain("Tarifas");
      expect((await getBanksPageProps(userA.session, NOW)).overridesNotice).toContain("Nubank");

      expect(
        await resolveCriterionOverrideAction(
          householdOnScreen,
          "nubank",
          "fees",
          "useReference",
          reviewedAtOf("nubank", "fees"),
        ),
      ).toEqual({
        status: "success",
        message: t.override.removed,
      });
      expect(
        await resolveCriterionOverrideAction(
          householdOnScreen,
          "nubank",
          "lockIn",
          "keepOwn",
          reviewedAtOf("nubank", "lockIn"),
        ),
      ).toEqual({
        status: "success",
        message: t.override.kept,
      });

      const after = await getBankDetailPageProps(userA.session, "nubank", NOW);
      expect(after?.criteria.find((item) => item.criterion === "fees")?.override).toBeNull();
      const lockIn = after?.criteria.find((item) => item.criterion === "lockIn");
      expect(lockIn?.scoreLabel).toBe("20");
      expect(lockIn?.override?.outdatedHint).toBeNull();
      expect((await getBanksPageProps(userA.session, NOW)).overridesNotice).toBeNull();
    });
  });

  it("offers a newer reference review and either drops or keeps the household's account-type correction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      signInAs(userA.session);
      await saveAccountTypeOverrideAction(
        initialActionState,
        accountTypeOverrideForm({ institutionId: "nubank", accountType: "joint", offered: true }),
      );
      await db.update(bankAccountTypeOverride).set({ baseReviewedAt: "2026-01-01" });

      const before = await getBankDetailPageProps(userA.session, "nubank", NOW);
      const joint = before?.accountTypes.find((item) => item.type === "joint");
      expect(joint?.override?.outdatedHint).toContain("Conta conjunta");

      expect(
        await resolveAccountTypeOverrideAction(
          householdOnScreen,
          "nubank",
          "joint",
          "useReference",
          accountTypeReviewedAtOf("nubank", "joint"),
        ),
      ).toEqual({ status: "success", message: t.accountTypes.removed });

      const after = await getBankDetailPageProps(userA.session, "nubank", NOW);
      expect(after?.accountTypes.find((item) => item.type === "joint")?.override).toBeNull();
    });
  });

  it("refuses a member's correction and a member's answer to the hint, without writing", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      signInAs(userA.session);
      await saveCriterionOverrideAction(
        initialActionState,
        overrideForm({ institutionId: "itau", criterion: "fees", score: "10" }),
      );
      await joinHousehold(db, userB.id, householdA, "member");
      const memberSession = { ...userB.session, householdId: householdA };
      signInAs(memberSession);

      expect(
        await saveCriterionOverrideAction(
          initialActionState,
          overrideForm({ institutionId: "itau", criterion: "fees", score: "99" }),
        ),
      ).toEqual({ status: "error", message: t.errors.notAllowed });
      expect(
        await resolveCriterionOverrideAction(
          householdOnScreen,
          "itau",
          "fees",
          "useReference",
          reviewedAtOf("itau", "fees"),
        ),
      ).toEqual({
        status: "error",
        message: t.errors.notAllowed,
      });

      const rows = await db.select().from(bankCriterionOverride);
      expect(rows.map((row) => row.score)).toEqual([10]);
      const detail = await getBankDetailPageProps(memberSession, "itau", NOW);
      expect(detail?.canManage).toBe(false);
      expect(detail?.criteria.find((item) => item.criterion === "fees")?.scoreLabel).toBe("10");
    });
  });

  it("refuses a member's account-type correction without writing", async () => {
    await withTwoUsers(async ({ db, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA, "member");
      const memberSession = { ...userB.session, householdId: householdA };
      signInAs(memberSession);

      expect(
        await saveAccountTypeOverrideAction(
          initialActionState,
          accountTypeOverrideForm({ institutionId: "itau", accountType: "joint", offered: true }),
        ),
      ).toEqual({ status: "error", message: t.errors.notAllowed });

      expect(await db.select().from(bankAccountTypeOverride)).toHaveLength(0);
    });
  });

  it("never touches another household's correction when answering the hint", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      signInAs(userB.session);
      await saveCriterionOverrideAction(
        initialActionState,
        overrideForm({ institutionId: "c6", criterion: "fees", score: "10" }),
      );
      signInAs(userA.session);

      await resolveCriterionOverrideAction(
        householdOnScreen,
        "c6",
        "fees",
        "useReference",
        reviewedAtOf("c6", "fees"),
      );

      expect(await db.select().from(bankCriterionOverride)).toHaveLength(1);
    });
  });

  it("never touches another household's account-type correction when answering the hint", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      signInAs(userB.session);
      await saveAccountTypeOverrideAction(
        initialActionState,
        accountTypeOverrideForm({ institutionId: "c6", accountType: "joint", offered: true }),
      );
      signInAs(userA.session);

      await resolveAccountTypeOverrideAction(
        householdOnScreen,
        "c6",
        "joint",
        "useReference",
        accountTypeReviewedAtOf("c6", "joint"),
      );

      expect(await db.select().from(bankAccountTypeOverride)).toHaveLength(1);
    });
  });

  it("has no page for an institution Feudo does not profile", async () => {
    await withTwoUsers(async ({ userA }) => {
      expect(await getBankDetailPageProps(userA.session, "banco-inexistente", NOW)).toBeNull();
    });
  });

  it("keeps asking when the household answers from a page that showed an older review", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      signInAs(userA.session);
      await saveCriterionOverrideAction(
        initialActionState,
        overrideForm({ institutionId: "nubank", criterion: "fees", score: "50" }),
      );
      await db.update(bankCriterionOverride).set({ baseReviewedAt: "2026-01-01" });

      expect(
        await resolveCriterionOverrideAction(
          householdOnScreen,
          "nubank",
          "fees",
          "keepOwn",
          "2026-02-01",
        ),
      ).toEqual({ status: "success", message: t.override.kept });
      expect(
        await resolveCriterionOverrideAction(
          householdOnScreen,
          "nubank",
          "fees",
          "keepOwn",
          "2999-01-01",
        ),
      ).toEqual({ status: "success", message: t.override.kept });

      const [row] = await db.select().from(bankCriterionOverride);
      expect(row?.baseReviewedAt).toBe(reviewedAtOf("nubank", "fees"));
      await db.update(bankCriterionOverride).set({ baseReviewedAt: "2026-01-01" });
      await resolveCriterionOverrideAction(
        householdOnScreen,
        "nubank",
        "fees",
        "keepOwn",
        "2026-02-01",
      );
      const detail = await getBankDetailPageProps(userA.session, "nubank", NOW);
      expect(
        detail?.criteria.find((item) => item.criterion === "fees")?.override?.outdatedHint,
      ).not.toBeNull();
    });
  });

  it("shows each household only its own figures and records the read as a banks access", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        institutionName: "Itaú",
        accounts: [seedAccount({ type: "investment", balanceCentavos: 1_234_00 })],
      });

      const propsA = await getBanksPageProps(userA.session, NOW);
      const propsB = await getBanksPageProps(userB.session, NOW);

      expect(propsA.cardCost.savingsTile.meta).toBe(t.cardCost.savings.oneAccount);
      expect(propsB.cardCost.savingsTile.meta).toBe(t.cardCost.savings.noAccounts);
      const accesses = await db.select().from(financialDataAccess);
      expect(accesses.map((access) => [access.householdId, access.kind]).sort()).toEqual(
        [
          [userA.session.householdId, "banks"],
          [userB.session.householdId, "banks"],
        ].sort(),
      );
    });
  });
});
