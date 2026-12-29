"use server";

import { revalidatePath } from "next/cache";

import {
  canManageHouseholdSettings,
  getViewerRole,
  householdScope,
  refuseStaleScreen,
  requireHouseholdSession,
} from "@/modules/households";

import type { ActionState } from "@/lib/action-state";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import { getDb } from "@/platform/db/client";
import type { AiActionState } from "./action-state";
import { removeAiKey, saveAiSettings } from "./ai-settings";
import { CATEGORY_SUGGESTION_RUNS_PER_DAY, runCategorySuggestions } from "./category-suggestions";
import { readAiProviderName, readEncryptionKey } from "./env";
import { createAiProvider } from "./provider";
import { ON_DEMAND_ANALYSES_PER_DAY, runOnDemandAnalysis } from "./service";
import { t } from "./strings";
import { saveAiSettingsFormSchema } from "./validation";

function revalidateReadingPages(): void {
  for (const path of [ROUTES.home, ROUTES.analyses]) {
    revalidatePath(path);
  }
}

function revalidateAiSettingsPages(): void {
  for (const path of [ROUTES.aiSettings, ROUTES.analyses, ROUTES.home]) {
    revalidatePath(path);
  }
}

export async function requestAnalysisAction(
  _prevState: AiActionState,
  formData: FormData,
): Promise<AiActionState> {
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) return stale;
  const outcome = await runOnDemandAnalysis(session, getDb());
  switch (outcome.status) {
    case "ok":
      revalidateReadingPages();
      return { status: "success", message: t.outcomes.ok };
    case "failed":
      revalidateReadingPages();
      return { status: "error", message: t.outcomes.failed };
    case "quota_exhausted":
      return {
        status: "info",
        message: interpolate(t.outcomes.exhausted, "{limit}", String(ON_DEMAND_ANALYSES_PER_DAY)),
      };
    case "in_progress":
      return { status: "info", message: t.outcomes.inProgress };
    case "no_accounts":
      return { status: "info", message: t.outcomes.noAccounts };
    case "before_start":
      return { status: "info", message: t.outcomes.beforeStart };
    case "disabled":
      return { status: "info", message: t.outcomes.disabled };
    case "no_time":
      return { status: "info", message: t.outcomes.noTime };
    case "invalid_input":
      return { status: "error", message: t.outcomes.invalidInput };
    case "key_rejected":
      return { status: "error", message: t.outcomes.keyRejected, settingsLink: true };
    case "no_credit":
      return { status: "error", message: t.outcomes.noCredit, settingsLink: true };
    case "key_cooldown":
      return { status: "info", message: t.outcomes.keyCooldown, settingsLink: true };
    case "awaiting_terms":
      return { status: "info", message: awaitingTermsMessage(outcome.names) };
    case "awaiting_deletion":
      return {
        status: "info",
        message: interpolate(t.outcomes.awaitingDeletion, "{names}", joinNames(outcome.names)),
      };
  }
}

function awaitingTermsMessage(names: string[]): string {
  return interpolate(
    names.length === 1 ? t.outcomes.awaitingTermsOne : t.outcomes.awaitingTermsMany,
    "{names}",
    joinNames(names),
  );
}

function joinNames(names: string[]): string {
  return new Intl.ListFormat("pt-BR").format(names);
}

function categorySuggestionOkMessage(suggestedCount: number): string {
  if (suggestedCount === 0) {
    return t.categorySuggestions.outcomes.okNone;
  }
  if (suggestedCount === 1) {
    return t.categorySuggestions.outcomes.okOne;
  }
  return interpolateAll(t.categorySuggestions.outcomes.okMany, { count: String(suggestedCount) });
}

// Any member may press "Sugerir categorias com IA" (Behaviour 1): unlike the
// key and family form below, nothing here is owner/admin-gated.
export async function requestCategorySuggestionsAction(
  _prevState: AiActionState,
  formData: FormData,
): Promise<AiActionState> {
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) return stale;
  const outcome = await runCategorySuggestions(session, getDb());
  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.categorize);
      return { status: "success", message: categorySuggestionOkMessage(outcome.suggestedCount) };
    case "failed":
      revalidatePath(ROUTES.categorize);
      return { status: "error", message: t.categorySuggestions.outcomes.failed };
    case "nothing_to_suggest":
      return { status: "info", message: t.categorySuggestions.outcomes.nothingToSuggest };
    case "quota_exhausted":
      return {
        status: "info",
        message: interpolateAll(t.categorySuggestions.outcomes.exhausted, {
          limit: String(CATEGORY_SUGGESTION_RUNS_PER_DAY),
        }),
      };
    case "in_progress":
      return { status: "info", message: t.categorySuggestions.outcomes.inProgress };
    case "disabled":
      return { status: "info", message: t.categorySuggestions.outcomes.disabled };
    case "no_time":
      return { status: "info", message: t.categorySuggestions.outcomes.noTime };
    case "key_rejected":
      return {
        status: "error",
        message: t.categorySuggestions.outcomes.keyRejected,
        settingsLink: true,
      };
    case "no_credit":
      return {
        status: "error",
        message: t.categorySuggestions.outcomes.noCredit,
        settingsLink: true,
      };
    case "key_cooldown":
      return { status: "info", message: t.outcomes.keyCooldown, settingsLink: true };
  }
}

// Only owner and admin may change the household's key or model families; a
// key is verified against Anthropic before it is ever stored (saveAiSettings)
// and nothing here ever puts the key itself in the response, a log or an
// error message.
export async function saveAiSettingsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = saveAiSettingsFormSchema.safeParse({
    apiKey: formData.get("apiKey"),
    monthlyFamily: formData.get("monthlyFamily"),
    onDemandFamily: formData.get("onDemandFamily"),
    categorySuggestionFamily: formData.get("categorySuggestionFamily"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.aiSettings.outcomes.invalidInput };
  }

  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) return stale;
  const db = getDb();
  const viewerRole = await getViewerRole(session, db);
  if (!canManageHouseholdSettings(viewerRole)) {
    return { status: "error", message: t.aiSettings.outcomes.notAllowed };
  }

  const provider = createAiProvider(readAiProviderName());
  if (provider === null) {
    return { status: "error", message: t.aiSettings.outcomes.unavailable };
  }
  let encryptionKey: string;
  try {
    encryptionKey = readEncryptionKey();
  } catch {
    return { status: "error", message: t.aiSettings.outcomes.unavailable };
  }

  const outcome = await saveAiSettings(householdScope(session), db, provider, encryptionKey, {
    apiKey: parsed.data.apiKey ?? null,
    monthlyFamily: parsed.data.monthlyFamily,
    onDemandFamily: parsed.data.onDemandFamily,
    categorySuggestionFamily: parsed.data.categorySuggestionFamily,
    updatedByUserId: session.userId,
  });

  switch (outcome.status) {
    case "ok":
      revalidateAiSettingsPages();
      return { status: "success", message: t.aiSettings.outcomes.saved };
    case "invalid_key":
      return { status: "error", message: t.aiSettings.outcomes.invalidKey };
    case "unavailable":
      return { status: "error", message: t.aiSettings.outcomes.unavailable };
    case "failed":
      return { status: "error", message: t.aiSettings.outcomes.failed };
    case "rate_limited":
      return { status: "error", message: t.aiSettings.outcomes.rateLimited };
  }
}

export async function removeAiKeyAction(householdId: string): Promise<ActionState> {
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(householdId, session);
  if (stale) return stale;
  const db = getDb();
  const viewerRole = await getViewerRole(session, db);
  if (!canManageHouseholdSettings(viewerRole)) {
    return { status: "error", message: t.aiSettings.outcomes.notAllowed };
  }

  const outcome = await removeAiKey(householdScope(session), db, session.userId);
  switch (outcome.status) {
    case "ok":
      revalidateAiSettingsPages();
      return { status: "success", message: t.aiSettings.outcomes.removed };
    case "failed":
      return { status: "error", message: t.aiSettings.outcomes.failed };
  }
}
