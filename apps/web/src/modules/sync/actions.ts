"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { ROUTES } from "@/lib/routes";
import { getDb } from "@/platform/db/client";
import type { ActionState } from "@/lib/action-state";
import { errorName } from "@/lib/error-name";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { refuseOtherViewer } from "@/modules/auth";
import { refuseStaleScreen, requireHouseholdSession } from "@/modules/households";

import { InvalidDataProviderError, MissingSecretError } from "./env";
import type { MoveFormState, SyncFormState } from "./form-state";
import {
  acceptConsent,
  addConnection,
  connectProvider,
  createSyncDeps,
  deleteConnection,
  MANUAL_SYNCS_PER_DAY,
  moveAccount,
  relabelAccount,
  removeCredentials,
  renameConnection,
  replaceConnectionItem,
  runHouseholdSyncNow,
  type AccountCounts,
  type SameAccountsRefusal,
  type HouseholdSyncOutcome,
  type SyncDeps,
} from "./service";
import {
  askAgainAboutAccounts,
  countHeldAccount,
  mergeRepeatedAccounts,
  separateAccounts,
  type HouseholdOverlap,
} from "./repeated-accounts";
import { t } from "./strings";
import {
  accountIdFormSchema,
  accountPairFormSchema,
  addConnectionFormSchema,
  connectionIdFormSchema,
  connectProviderFormSchema,
  moveAccountFormSchema,
  relabelAccountFormSchema,
  renameConnectionFormSchema,
  replaceConnectionItemFormSchema,
} from "./validation";

function revalidateAccountPages(): void {
  revalidatePath(ROUTES.home);
  revalidatePath(ROUTES.finances);
  revalidatePath(ROUTES.accounts);
}

// formData.get returns null for a field the form never sent; the schema
// itself treats a blank institution name as absent, so null collapses to the
// same empty string rather than needing its own branch.
function institutionNameInput(formData: FormData): string {
  const value = formData.get("institutionName");
  return typeof value === "string" ? value : "";
}

function itemIdError(message: string): SyncFormState {
  return { status: "error", message, field: "providerItemId" };
}

const confirmationInput = (formData: FormData) => formData.get("confirmation") ?? undefined;

function withOverlap(message: string, { heldOut, tookOver, lookAlikes }: HouseholdOverlap): string {
  const strings = t.connections;
  const saying = (
    accounts: HouseholdOverlap["heldOut"],
    sentences: Record<"own" | "other", string>,
  ) => accounts.map((each) => ({ ...each, sentence: sentences[each.isOwn ? "own" : "other"] }));
  const said = [
    ...saying(heldOut, strings.heldOut),
    ...saying(tookOver, strings.tookOver),
    ...saying(lookAlikes, strings.looksAlike),
  ].map(({ sentence, accountName, institutionName, personName }) =>
    interpolateAll(sentence, {
      account: accountName,
      institution: institutionName,
      person: personName,
    }),
  );
  return [
    message,
    ...said,
    ...(heldOut.length > 0 ? [strings.heldOutWayBack] : []),
    ...(lookAlikes.length > 0 ? [strings.looksAlikeAnswer] : []),
  ].join(" ");
}

function countedAccounts({ accounts, investments }: AccountCounts): string {
  const { counts } = t.connections.replaceItemDialog;
  return [
    accounts > 0
      ? interpolate(accounts === 1 ? counts.account : counts.accounts, "{count}", String(accounts))
      : null,
    investments > 0
      ? interpolate(
          investments === 1 ? counts.investment : counts.investments,
          "{count}",
          String(investments),
        )
      : null,
  ]
    .filter((part) => part !== null)
    .join(counts.and);
}

function replacedMessage(
  outcome: { closed: AccountCounts; arrived: AccountCounts } & HouseholdOverlap,
): string {
  const dialog = t.connections.replaceItemDialog;
  const parts = [
    { list: countedAccounts(outcome.closed), sentence: dialog.closed },
    { list: countedAccounts(outcome.arrived), sentence: dialog.arrived },
  ].flatMap(({ list, sentence }) => (list ? [interpolate(sentence, "{list}", list)] : []));
  return withOverlap([dialog.replaced, ...parts].join(" "), outcome);
}

const listOf = (names: readonly string[]) =>
  new Intl.ListFormat("pt-BR", { type: "conjunction" }).format([...new Set(names)]);

function repeatedState(refusal: SameAccountsRefusal, itemId: string): SyncFormState {
  const { one, many, next } = t.errors.sameConnection;
  const isOne = new Set(refusal.accountNames).size === 1;
  return {
    status: "error",
    message: interpolateAll(`${isOne ? one : many} ${next}`, {
      accounts: listOf(refusal.accountNames),
      institution: refusal.institutionName,
    }),
    field: "providerItemId",
    confirmable: { itemId, confirmation: "leaveOut" },
  };
}

function invalidFormState(issues: { path: PropertyKey[] }[]): SyncFormState {
  return issues.every((issue) => issue.path[0] === "providerItemId")
    ? itemIdError(t.errors.malformedItemId)
    : { status: "error", message: t.errors.invalidInput };
}

type ProviderRefusal =
  | "rate_limited"
  | "invalid_credentials"
  | "item_not_found"
  | "already_connected"
  | "current_item"
  | "reauthorization_required"
  | "still_loading"
  | "provider_unavailable"
  | "failed";

function providerRefusalState(
  status: ProviderRefusal,
  reauthorizationMessage: string = t.errors.reauthorizationRequiredPasteHere,
): SyncFormState {
  switch (status) {
    case "rate_limited":
      return { status: "error", message: t.errors.rateLimited };
    case "invalid_credentials":
      return { status: "error", message: t.errors.invalidCredentials };
    case "item_not_found":
      return itemIdError(t.errors.itemNotFound);
    case "already_connected":
      return itemIdError(t.errors.alreadyConnected);
    case "current_item":
      return itemIdError(t.errors.currentItem);
    case "reauthorization_required":
      return itemIdError(reauthorizationMessage);
    case "still_loading":
      return itemIdError(t.errors.stillLoading);
    case "provider_unavailable":
      return { status: "error", message: t.errors.providerUnavailable };
    case "failed":
      return { status: "error", message: t.errors.connectFailed };
  }
}

export type AcceptConsentState = ActionState | { status: "accepted"; consentId: string };

export async function acceptConsentAction(
  _prevState: AcceptConsentState,
  formData: FormData,
): Promise<AcceptConsentState> {
  if (formData.get("accepted") !== "on") {
    return { status: "error", message: t.errors.invalidInput };
  }
  const session = await requireHouseholdSession();
  const refusal =
    refuseOtherViewer(formData.get("viewerId"), session) ??
    refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await acceptConsent(session, getDb());

  switch (outcome.status) {
    case "ok":
      return { status: "accepted", consentId: outcome.consentId };
    case "failed":
      return { status: "error", message: t.errors.connectFailed };
  }
}

function syncDepsOrMisconfigured(): SyncDeps | ActionState {
  try {
    return createSyncDeps();
  } catch (error) {
    if (error instanceof MissingSecretError || error instanceof InvalidDataProviderError) {
      return { status: "error", message: t.errors.misconfigured };
    }
    throw error;
  }
}

function isActionState(value: SyncDeps | ActionState): value is ActionState {
  return "status" in value;
}

function savedRefusal(state: SyncFormState): SyncFormState {
  return state.status === "error"
    ? { ...state, message: `${t.errors.credentialsSavedBut} ${state.message}` }
    : state;
}

export async function connectProviderAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<SyncFormState> {
  const parsed = connectProviderFormSchema.safeParse({
    consentId: formData.get("consentId"),
    clientId: formData.get("clientId"),
    clientSecret: formData.get("clientSecret"),
    providerItemId: formData.get("providerItemId"),
    institutionName: institutionNameInput(formData),
    confirmation: confirmationInput(formData),
  });
  if (!parsed.success) {
    return invalidFormState(parsed.error.issues);
  }

  const deps = syncDepsOrMisconfigured();
  if (isActionState(deps)) {
    return deps;
  }
  const session = await requireHouseholdSession();
  const refusal =
    refuseOtherViewer(formData.get("viewerId"), session) ??
    refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await connectProvider(parsed.data, session, getDb(), deps);

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      if (outcome.heldOut.length + outcome.tookOver.length + outcome.lookAlikes.length === 0) {
        redirect(ROUTES.home);
      }
      return {
        status: "success",
        message: withOverlap(t.connections.addDialog.added, outcome),
      };
    case "credentials_saved":
      revalidateAccountPages();
      return {
        status: "success",
        message: interpolate(t.form.credentialsSaved, "{institution}", outcome.institutionName),
      };
    case "consent_required":
      return { status: "error", message: t.errors.consentRequired };
    case "same_connection":
      return savedRefusal(repeatedState(outcome, parsed.data.providerItemId));
    case "rate_limited":
    case "invalid_credentials":
      return providerRefusalState(outcome.status);
    case "item_not_found":
    case "reauthorization_required":
    case "still_loading":
      return savedRefusal(providerRefusalState(outcome.status));
    case "provider_unavailable":
    case "failed": {
      const state = providerRefusalState(outcome.status);
      return "credentialsSaved" in outcome ? savedRefusal(state) : state;
    }
  }
}

export async function addConnectionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<SyncFormState> {
  const parsed = addConnectionFormSchema.safeParse({
    providerItemId: formData.get("providerItemId"),
    institutionName: institutionNameInput(formData),
    confirmation: confirmationInput(formData),
  });
  if (!parsed.success) {
    return invalidFormState(parsed.error.issues);
  }
  if (formData.get("accepted") !== "on") {
    return { status: "error", message: t.errors.invalidInput };
  }

  const deps = syncDepsOrMisconfigured();
  if (isActionState(deps)) {
    return deps;
  }
  const session = await requireHouseholdSession();
  const refusal =
    refuseOtherViewer(formData.get("viewerId"), session) ??
    refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await addConnection(parsed.data, session, getDb(), deps);

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return {
        status: "success",
        message: withOverlap(t.connections.addDialog.added, outcome),
      };
    case "no_credentials":
      return { status: "error", message: t.errors.noCredentials };
    case "credentials_unreadable":
      return { status: "error", message: t.errors.credentialsUnreadable };
    case "same_connection":
      return repeatedState(outcome, parsed.data.providerItemId);
    case "rate_limited":
    case "invalid_credentials":
    case "item_not_found":
    case "already_connected":
    case "reauthorization_required":
    case "still_loading":
    case "provider_unavailable":
    case "failed":
      return providerRefusalState(outcome.status, t.errors.reauthorizationRequired);
  }
}

export async function replaceConnectionItemAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<SyncFormState> {
  const parsed = replaceConnectionItemFormSchema.safeParse({
    connectionId: formData.get("connectionId"),
    providerItemId: formData.get("providerItemId"),
  });
  if (!parsed.success) {
    return invalidFormState(parsed.error.issues);
  }
  if (formData.get("accepted") !== "on") {
    return { status: "error", message: t.errors.invalidInput };
  }

  const deps = syncDepsOrMisconfigured();
  if (isActionState(deps)) {
    return deps;
  }
  const session = await requireHouseholdSession();
  const outcome = await replaceConnectionItem(parsed.data, session, getDb(), deps);

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      return { status: "success", message: replacedMessage(outcome) };
    case "not_found":
      return { status: "error", message: t.errors.connectionNotFound };
    case "no_credentials":
      return { status: "error", message: t.errors.noCredentials };
    case "credentials_unreadable":
      return { status: "error", message: t.errors.credentialsUnreadable };
    case "different_accounts":
      return itemIdError(t.errors.differentAccounts);
    case "already_connected":
      return itemIdError(
        interpolate(t.errors.onAnotherConnection, "{institution}", outcome.institutionName),
      );
    case "rate_limited":
    case "invalid_credentials":
    case "item_not_found":
    case "current_item":
    case "reauthorization_required":
    case "still_loading":
    case "provider_unavailable":
    case "failed":
      return providerRefusalState(outcome.status);
  }
}

export async function removeCredentialsAction(viewerId: unknown): Promise<ActionState> {
  const session = await requireHouseholdSession();
  const refusal = refuseOtherViewer(viewerId, session);
  if (refusal) {
    return refusal;
  }
  const outcome = await removeCredentials(session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.connections.removeCredentialsDialog.removed };
    case "not_found":
      return { status: "error", message: t.errors.noCredentials };
    case "failed":
      return { status: "error", message: t.errors.connectFailed };
  }
}

export async function deleteConnectionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = connectionIdFormSchema.safeParse({ connectionId: formData.get("connectionId") });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const session = await requireHouseholdSession();
  const outcome = await deleteConnection(parsed.data.connectionId, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.connections.deleteDialog.deleted };
    case "not_found":
      return { status: "error", message: t.errors.connectionNotFound };
    case "failed":
      return { status: "error", message: t.errors.connectFailed };
  }
}

export async function renameConnectionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = renameConnectionFormSchema.safeParse({
    connectionId: formData.get("connectionId"),
    institutionName: formData.get("institutionName"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const session = await requireHouseholdSession();
  const outcome = await renameConnection(parsed.data, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.connections.renameDialog.renamed };
    case "not_found":
      return { status: "error", message: t.errors.connectionNotFound };
    case "failed":
      return { status: "error", message: t.errors.connectFailed };
  }
}

export async function relabelAccountAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = relabelAccountFormSchema.safeParse({
    accountId: formData.get("accountId"),
    label: formData.get("label"),
    sharedSince: formData.get("sharedSince"),
    kind: formData.get("kind"),
    memberIds: formData.getAll("memberIds"),
  });
  if (!parsed.success) {
    const dateRefused = parsed.error.issues.some((issue) => issue.path[0] === "sharedSince");
    return { status: "error", message: dateRefused ? t.errors.invalidDate : t.errors.invalidInput };
  }

  const session = await requireHouseholdSession();
  const outcome = await relabelAccount(parsed.data, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.accounts.relabelled };
    case "not_found":
      return { status: "error", message: t.errors.accountNotFound };
    case "future_date":
      return { status: "error", message: t.errors.invalidDate };
    case "not_member":
      return { status: "error", message: t.errors.personNotMember };
    case "failed":
      return { status: "error", message: t.errors.connectFailed };
  }
}

export async function moveAccountAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<MoveFormState> {
  const parsed = moveAccountFormSchema.safeParse({
    accountId: formData.get("accountId"),
    householdId: formData.get("householdId"),
    confirmation: confirmationInput(formData),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const session = await requireHouseholdSession();
  const outcome = await moveAccount(parsed.data, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      return { status: "success", message: t.connections.moveDialog.moved };
    case "not_found":
      return { status: "error", message: t.errors.accountNotMovable };
    case "not_member":
      return { status: "error", message: t.errors.notAMember };
    case "already_in_household":
      return {
        status: "error",
        message: interpolateAll(t.errors.alreadyInHousehold, { person: outcome.personName }),
        repeatedIn: parsed.data.householdId,
      };
    case "failed":
      return { status: "error", message: t.errors.moveFailed };
  }
}

function parsePair(formData: FormData) {
  return accountPairFormSchema.safeParse({
    accountId: formData.get("accountId"),
    otherAccountId: formData.get("otherAccountId"),
  });
}

export async function mergeRepeatedAccountsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parsePair(formData);
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) {
    return stale;
  }
  const outcome = await mergeRepeatedAccounts(parsed.data, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      return {
        status: "success",
        message: interpolateAll(t.repeated.merged[outcome.held.isOwn ? "own" : "other"], {
          account: outcome.held.accountName,
          person: outcome.held.personName,
          institution: outcome.held.institutionName,
        }),
      };
    case "not_found":
      return { status: "error", message: t.repeated.changed };
    case "failed":
      return { status: "error", message: t.repeated.failed };
  }
}

export async function separateAccountsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parsePair(formData);
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) {
    return stale;
  }
  const outcome = await separateAccounts(parsed.data, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.repeated.separated };
    case "not_found":
      return { status: "error", message: t.repeated.changed };
    case "failed":
      return { status: "error", message: t.repeated.failed };
  }
}

export async function askAgainAboutAccountsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parsePair(formData);
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) {
    return stale;
  }
  const outcome = await askAgainAboutAccounts(parsed.data, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.repeated.askingAgain };
    case "not_found":
      return { status: "error", message: t.repeated.changed };
    case "failed":
      return { status: "error", message: t.repeated.failed };
  }
}

export async function countHeldAccountAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = accountIdFormSchema.safeParse({ accountId: formData.get("accountId") });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }
  const session = await requireHouseholdSession();
  const outcome = await countHeldAccount(parsed.data.accountId, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      return {
        status: "success",
        message: interpolate(t.connections.countedHeld, "{account}", outcome.accountName),
      };
    case "not_found":
      return { status: "error", message: t.errors.accountNotHeldOut };
    case "failed":
      return { status: "error", message: t.repeated.failed };
  }
}

export async function syncNowAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const deps = syncDepsOrMisconfigured();
  if (isActionState(deps)) {
    return deps;
  }
  const session = await requireHouseholdSession();
  const stale = refuseStaleScreen(formData.get("householdId"), session);
  if (stale) {
    return stale;
  }
  let outcome: HouseholdSyncOutcome;
  try {
    outcome = await runHouseholdSyncNow(session, getDb(), deps);
  } catch (error) {
    console.warn(`sync: manual sync failed (${errorName(error)})`);
    return { status: "error", message: t.manualSync.unexpected };
  }

  switch (outcome.status) {
    case "ok":
      revalidateAccountPages();
      return { status: "success", message: t.manualSync.done };
    case "partial":
      revalidateAccountPages();
      return { status: "error", message: t.manualSync.partial };
    case "failed":
      revalidateAccountPages();
      return { status: "error", message: t.manualSync.failed };
    case "nothing_to_sync":
      return { status: "error", message: t.manualSync.nothingToSync };
    case "quota_exhausted":
      revalidateAccountPages();
      return {
        status: "error",
        message: interpolate(t.manualSync.exhausted, "{limit}", String(MANUAL_SYNCS_PER_DAY)),
      };
  }
}
