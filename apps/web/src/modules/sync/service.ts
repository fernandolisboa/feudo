import { z } from "zod";

import type { CurrentSession } from "@/modules/auth";
import type { HouseholdScope, HouseholdSession } from "@/modules/households";
import {
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  householdScope,
  lockMembershipScope,
} from "@/modules/households";
import { carryTransactionAnnotations } from "@/modules/ledger";
import { createNotifierFromEnv, type Notifier } from "@/modules/notifications";
import {
  findReplacementsToCarry,
  findSameAccounts,
  localDateOf,
  matchReconnectedItem,
  shiftIsoDate,
  type ReconnectedAccount,
  type ReconnectedAccountMatch,
  type SameAccountEvidence,
  type StoredReconnectedAccount,
} from "@feudo/core";

import { errorName } from "@/lib/error-name";
import type { Outcome, SimpleOutcome } from "@/lib/outcome";
import type { Database, DatabaseOrTransaction } from "@/platform/db/client";
import { CONSENT_MAX_AGE_MS, CONSENT_SCOPE_VERSION, currentConsentScopeText } from "./consent-text";
import {
  decryptSecret,
  encryptSecret,
  EncryptionKeyMismatchError,
  MalformedCiphertextError,
  PROVIDER_CREDENTIALS_PURPOSE,
} from "@/platform/crypto";
import { readEncryptionKey, type SyncEnv } from "./env";
import type {
  DataProvider,
  NormalizedAccount,
  NormalizedTransaction,
  ProviderClient,
  ProviderConnection,
  ProviderCredentials,
  TransactionsAccount,
} from "./provider/provider";
import {
  endpointCollection,
  PROVIDER_REQUEST_TIMEOUT_MS,
  ProviderListingTooLongError,
  ProviderReadAbortedError,
  ProviderResponseShapeError,
  ProviderUnavailableError,
} from "./provider/provider";
import { getDataProvider } from "./provider/select";
import {
  ConnectionItemChangedError,
  ConnectionNotOwnedError,
  createHouseholdAccountsRepository,
  createManualSyncQuotaRepository,
  createSyncUserRepository,
  listConnectionsToSync,
  listHouseholdConnectionsToSync,
  type AccountToMove,
  type ComparableAccount,
  type ConnectionToSync,
  type DataProviderKind,
  type SyncUserRepository,
} from "./repository";
import { scopeForUser, userScope } from "./scope";
import type { ConnectionSyncFailure } from "./sync-status";
import { reachedRepeatedFailure, shouldNarrowFirstSync } from "./sync-status";
import {
  accountReadWindow,
  isWideReadDue,
  narrowedFirstSyncSince,
  transactionsSince,
  type ReadWindow,
} from "./transactions-window";
import type {
  AddConnectionFormInput,
  ConnectProviderFormInput,
  MoveAccountFormInput,
  RelabelAccountFormInput,
  RenameConnectionFormInput,
  ReplaceConnectionItemFormInput,
} from "./validation";

export type SyncDeps = {
  provider: DataProvider;
  encryptionKey: string;
  notifier: Notifier;
};

// Throws MissingSecretError / InvalidDataProviderError when the environment
// is incomplete: the actions map those to one "misconfigured" message.
export function createSyncDeps(env: SyncEnv = process.env): SyncDeps {
  return {
    provider: getDataProvider(env),
    encryptionKey: readEncryptionKey(env),
    notifier: createNotifierFromEnv(env),
  };
}

const PROVIDER_KIND: DataProviderKind = "pluggy";

const storedCredentialsSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});

function serializeCredentials(
  credentials: ProviderCredentials,
  encryptionKey: string,
  userId: string,
): string {
  return encryptSecret(
    JSON.stringify(credentials),
    encryptionKey,
    PROVIDER_CREDENTIALS_PURPOSE,
    userId,
  );
}

function deserializeCredentials(
  ciphertext: string,
  encryptionKey: string,
  userId: string,
): ProviderCredentials {
  return storedCredentialsSchema.parse(
    JSON.parse(decryptSecret(ciphertext, encryptionKey, PROVIDER_CREDENTIALS_PURPOSE, userId)),
  );
}

// The provider's own status and endpoint are the two facts that say whether a
// failed read is an outage, a rejected request or a payload Feudo cannot read.
// Only the endpoint's collection is kept: the rest of the path is a provider
// item id, which belongs in no log.
function providerFailureDetail(error: unknown): string {
  if (error instanceof ProviderUnavailableError) {
    return `${error.name} status=${error.status === undefined ? "none" : String(error.status)}`;
  }
  if (error instanceof ProviderResponseShapeError) {
    const fields = error.fields.length === 0 ? "" : ` fields=${error.fields.join(",")}`;
    return `${error.name} endpoint=${endpointCollection(error.endpoint)}${fields}`;
  }
  if (error instanceof ProviderListingTooLongError) {
    return `${error.name} endpoint=${endpointCollection(error.endpoint)}`;
  }
  return errorName(error);
}

function isProviderFailure(error: unknown): boolean {
  return (
    error instanceof ProviderUnavailableError ||
    error instanceof ProviderResponseShapeError ||
    error instanceof ProviderListingTooLongError
  );
}

function isUnreadableCredentialsFailure(error: unknown): boolean {
  return (
    error instanceof EncryptionKeyMismatchError ||
    error instanceof MalformedCiphertextError ||
    error instanceof SyntaxError ||
    error instanceof z.ZodError
  );
}

export type AcceptConsentOutcome = Outcome<{ consentId: string }, "failed">;

export async function acceptConsent(
  session: CurrentSession,
  db: Database,
): Promise<AcceptConsentOutcome> {
  try {
    const consentId = await createSyncUserRepository(userScope(session)).createConsent(db, {
      scopeVersion: CONSENT_SCOPE_VERSION,
      scopeText: currentConsentScopeText(),
    });
    return { status: "ok", consentId };
  } catch {
    return { status: "failed" };
  }
}

// A consent backs exactly one connection (ADR-0008): one already referenced
// by a connection cannot be replayed from the wizard's hidden field to
// record more connections under one checkbox.
async function findUsableConsent(
  repository: SyncUserRepository,
  db: Database,
  consentId: string,
): Promise<boolean> {
  const consent = await repository.findConsent(db, consentId);
  if (!consent || consent.used) {
    return false;
  }
  return Date.now() - consent.acceptedAt.getTime() <= CONSENT_MAX_AGE_MS;
}

// Server Actions never pass through Better Auth's limiter (auth/options.ts),
// so the three entry points that reach the provider keep their own per-user
// ceiling: enough for a person mistyping a secret, not for a script turning
// Feudo into a credential-testing proxy against Pluggy.
export const AUTH_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_ATTEMPTS_PER_WINDOW = 5;

// Records the attempt before counting it: two requests racing to read the
// count below the ceiling before either commits its insert would otherwise
// both pass. Recording first means the count each sees already includes its
// own attempt, so the ceiling holds even when two attempts land together.
async function reserveAuthAttempt(repository: SyncUserRepository, db: Database): Promise<boolean> {
  await repository.recordAuthAttempt(db);
  const recent = await repository.countAuthAttemptsSince(
    db,
    new Date(Date.now() - AUTH_ATTEMPT_WINDOW_MS),
  );
  return recent <= AUTH_ATTEMPTS_PER_WINDOW;
}

export type LookAlikeAccount = { accountName: string; personName: string };

// An account left in no household because another connection already brought it there.
export type HeldAccount = LookAlikeAccount & { holderClosed: boolean };

// The accounts a connection brought that the household already had: proven by
// their transactions and held out, or only alike and let in.
export type HouseholdOverlap = { heldOut: HeldAccount[]; lookAlikes: LookAlikeAccount[] };

type SameAccountsRefusal = {
  status: "same_connection" | "similar_connection";
  institutionName: string;
};

type ItemRefusal =
  | SimpleOutcome<
      | "item_not_found"
      | "reauthorization_required"
      | "still_loading"
      | "provider_unavailable"
      | "failed"
    >
  | SameAccountsRefusal;

type ConnectionRefusal = ItemRefusal | { status: "already_connected"; institutionName: string };

type EstablishedConnection = {
  connectionId: string;
  accountsCount: number;
} & HouseholdOverlap;

type ConnectionOutcome = ({ status: "ok" } & EstablishedConnection) | ConnectionRefusal;

const REPLACEMENT_DATE_SPREAD_DAYS = 7;

type AccountPlan = { account: TransactionsAccount; window: ReadWindow };

type AccountRead = {
  account: TransactionsAccount;
  since: string;
  ids: Set<string>;
  createdNearWindowStart: string[];
};

type ConnectionSnapshot = {
  accounts: NormalizedAccount[];
  transactions: NormalizedTransaction[];
  reads: AccountRead[];
};

async function listProviderAccounts(
  client: ProviderClient,
  providerItemId: string,
): Promise<NormalizedAccount[]> {
  return [
    ...(await client.listAccounts(providerItemId)),
    ...(await client.listInvestmentPositions(providerItemId)),
  ];
}

// Investment positions are accounts of type "investment" in Feudo's shape
// (ADR-0005) but not accounts at the provider: their movements live behind
// another endpoint and are not part of the ledger yet, so only the accounts
// that hold transactions are asked for them.
function planReads(
  accounts: NormalizedAccount[],
  windowFor: (account: TransactionsAccount) => ReadWindow,
): AccountPlan[] {
  const ledgerAccounts = new Map(
    accounts
      .filter((account) => account.type !== "investment")
      .map((account) => [account.providerAccountId, account]),
  );
  return [...ledgerAccounts.values()].map((account) => ({ account, window: windowFor(account) }));
}

// Only this read may be given up on: a connection whose whole history was
// "created" lately would otherwise never sync again.
async function readCreatedSince(
  client: ProviderClient,
  account: TransactionsAccount,
  since: Date,
  connectionLabel: string,
): Promise<NormalizedTransaction[]> {
  try {
    return await client.listTransactionsCreatedSince(account, since);
  } catch (error) {
    if (!(error instanceof ProviderListingTooLongError)) {
      throw error;
    }
    console.warn(
      `sync: connection ${connectionLabel}'s ${endpointCollection(error.endpoint)} created-since listing exceeded the page cap, reading by date only`,
    );
    return [];
  }
}

// Where both reads return an id, the dated one comes later and wins.
async function readTransactions(
  client: ProviderClient,
  accounts: NormalizedAccount[],
  plan: AccountPlan[],
  connectionLabel: string,
): Promise<ConnectionSnapshot> {
  const transactions: NormalizedTransaction[] = [];
  const reads: AccountRead[] = [];
  for (const { account, window } of plan) {
    const created = window.createdSince
      ? await readCreatedSince(client, account, window.createdSince, connectionLabel)
      : [];
    const rows = [...created, ...(await client.listTransactionsSince(account, window.since))];
    transactions.push(...rows);
    reads.push({
      account,
      since: window.since,
      ids: new Set(rows.map((row) => row.providerTransactionId)),
      createdNearWindowStart: created
        .map((row) => row.date)
        .filter((date) => date < shiftIsoDate(window.since, REPLACEMENT_DATE_SPREAD_DAYS)),
    });
  }
  return { accounts, transactions, reads };
}

type Removals = {
  found: NormalizedTransaction[];
  removals: { providerAccountId: string; providerTransactionIds: string[] }[];
};

const REMOVED_RECHECK_DAYS = 60;

function removedRecheckSince(now: Date): Date {
  return new Date(now.getTime() - REMOVED_RECHECK_DAYS * 24 * 60 * 60 * 1000);
}

// A provider failure of one lookup only skips that step, for that account.
async function findByIdOrWarn(
  client: ProviderClient,
  account: TransactionsAccount,
  ids: string[],
  failureMessage: string,
): Promise<NormalizedTransaction[] | null> {
  if (ids.length === 0) {
    return [];
  }
  try {
    return await client.findTransactions(account, ids);
  } catch (error) {
    if (!isProviderFailure(error)) {
      throw error;
    }
    console.warn(`${failureMessage} (${providerFailureDetail(error)})`);
    return null;
  }
}

// A stored row that neither read returned is asked for by id when it should
// have been there: dated inside the window, or near a newly created row dated
// around its start (the provider replaces a changed transaction under a new
// id). Found, it was only redated; not found, the provider removed it. Rows
// removed lately are then asked for too, since an id can come back.
async function reconcileTransactions(
  client: ProviderClient,
  repository: SyncUserRepository,
  db: Database,
  connectionId: string,
  reads: AccountRead[],
  now: Date,
  itemReplacedAt: Date | null,
): Promise<Removals> {
  const removedSince = removedRecheckSince(now);
  const result: Removals = { found: [], removals: [] };
  for (const { account, since, ids, createdNearWindowStart } of reads) {
    const { providerAccountId } = account;
    const live = await repository.listLiveTransactionIds(db, connectionId, providerAccountId, {
      since,
      around: [...new Set(createdNearWindowStart)].map((date) => ({
        from: shiftIsoDate(date, -REPLACEMENT_DATE_SPREAD_DAYS),
        to: shiftIsoDate(date, REPLACEMENT_DATE_SPREAD_DAYS),
      })),
    });
    const missing = live.filter((id) => !ids.has(id));
    const confirmed = await findByIdOrWarn(
      client,
      account,
      missing,
      `sync: confirming removed transactions of one account of connection ${connectionId} failed, none marked`,
    );
    if (confirmed) {
      result.found.push(...confirmed);
      const foundIds = new Set(confirmed.map((row) => row.providerTransactionId));
      const gone = missing.filter((id) => !foundIds.has(id));
      if (gone.length > 0) {
        result.removals.push({ providerAccountId, providerTransactionIds: gone });
      }
    }

    const removed = await repository.listRemovedTransactionIds(
      db,
      connectionId,
      providerAccountId,
      { since: removedSince, itemReplacedAt },
    );
    const returned = await findByIdOrWarn(
      client,
      account,
      removed.filter((id) => !ids.has(id)),
      `sync: rechecking removed transactions of one account of connection ${connectionId} failed, none restored`,
    );
    result.found.push(...(returned ?? []));
  }
  return result;
}

// The provider replaces a changed transaction under a new id, and what members
// chose on the old row would stay behind with it.
async function carryToReplacements(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: Pick<ConnectionToSync, "id" | "userId">,
  now: Date,
): Promise<void> {
  const removedSince = removedRecheckSince(now);
  const { removed, live } = await repository.listReplacementCandidates(
    db,
    connection.id,
    removedSince,
  );
  const pairs = findReplacementsToCarry(removed, live, {
    removed: new Set(
      removed.filter((row) => row.removedAt?.getTime() === now.getTime()).map((row) => row.id),
    ),
    arrived: new Set(
      live.filter((row) => row.firstSeenAt.getTime() === now.getTime()).map((row) => row.id),
    ),
  });
  await carryTransactionAnnotations(db, { userId: connection.userId }, pairs);
}

function incomingAccounts(snapshot: ConnectionSnapshot): ReconnectedAccount[] {
  const accounts = new Map(snapshot.accounts.map((each) => [each.providerAccountId, each]));
  const rows = new Map(snapshot.transactions.map((each) => [each.providerTransactionId, each]));
  return [...accounts.values()].map((account) => ({
    ...account,
    key: account.providerAccountId,
    transactions: [...rows.values()]
      .filter((row) => row.providerAccountId === account.providerAccountId)
      .map((row) => ({ ...row, key: row.providerTransactionId })),
  }));
}

type OverlapByProviderId = {
  heldOut: (HeldAccount & { providerAccountId: string })[];
  lookAlikes: LookAlikeAccount[];
};

// Among the accounts new to a connection: one it already has is never judged
// again. Only inside a transaction.
async function findHouseholdOverlap(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: Pick<ConnectionToSync, "id" | "userId">,
  snapshot: ConnectionSnapshot,
  now: Date,
): Promise<OverlapByProviderId> {
  const none: OverlapByProviderId = { heldOut: [], lookAlikes: [] };
  const known = await repository.listProviderAccountIds(db, connection.id);
  const added = incomingAccounts(snapshot).filter((account) => !known.has(account.key));
  if (added.length === 0) {
    return none;
  }
  const householdId = await repository.findDefaultHouseholdId(db, connection.id);
  const destination = householdId
    ? await lockMembershipScope(db, connection.userId, householdId)
    : null;
  if (!destination) {
    return none;
  }
  const accounts = createHouseholdAccountsRepository(destination, scopeForUser(connection.userId));
  await accounts.lockAccounts(db);
  const stored = await accounts.listAccountsToCompare(db, {
    like: added,
    since: transactionsSince(now, null),
    excludingConnectionId: connection.id,
  });
  const heldOut = pairAccounts(stored, added, "rows").map(({ holder, account }) => ({
    providerAccountId: account.key,
    accountName: account.name,
    personName: holder.connectedByName,
    holderClosed: holder.account.closed,
  }));
  const heldIds = new Set(heldOut.map((each) => each.providerAccountId));
  // Not the user's own: adding a connection already asked about those.
  const lookAlikes = pairAccounts(
    stored.filter((each) => each.connectedByUserId !== connection.userId),
    added.filter((account) => !heldIds.has(account.key)),
    "attributes",
  ).map(({ holder, account }) => ({
    accountName: account.name,
    personName: holder.connectedByName,
  }));
  return { heldOut, lookAlikes };
}

function pairAccounts(
  stored: readonly ComparableAccount[],
  incoming: readonly ReconnectedAccount[],
  evidence: SameAccountEvidence,
): { holder: ComparableAccount; account: ReconnectedAccount }[] {
  return findSameAccounts(
    stored.map((each) => each.account),
    incoming,
  ).flatMap((pair) => {
    const holder = stored.find((each) => each.account.key === pair.storedKey);
    const account = incoming.find((each) => each.key === pair.incomingKey);
    return pair.evidence === evidence && holder && account ? [{ holder, account }] : [];
  });
}

async function upsertSnapshotAccounts(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: Pick<ConnectionToSync, "id" | "userId">,
  snapshot: ConnectionSnapshot,
  now: Date,
): Promise<{ accountsCount: number } & HouseholdOverlap> {
  const { heldOut, lookAlikes } = await findHouseholdOverlap(
    repository,
    db,
    connection,
    snapshot,
    now,
  );
  const accountsCount = await repository.upsertAccounts(db, connection.id, snapshot.accounts, {
    syncedAt: now,
    unassigned: new Set(heldOut.map((each) => each.providerAccountId)),
  });
  return {
    accountsCount,
    heldOut: heldOut.map(({ accountName, personName, holderClosed }) => ({
      accountName,
      personName,
      holderClosed,
    })),
    lookAlikes,
  };
}

// What a successful read of a connection stores, inside the caller's
// transaction and after it locked the connection.
async function writeSnapshot(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: Pick<ConnectionToSync, "id" | "userId">,
  snapshot: ConnectionSnapshot,
  removed: Removals,
  read: { now: Date; providerUpdatedAt: Date | null },
): Promise<HouseholdOverlap> {
  const { now } = read;
  const { heldOut, lookAlikes } = await upsertSnapshotAccounts(
    repository,
    db,
    connection,
    snapshot,
    now,
  );
  await repository.closeUnlistedAccounts(
    db,
    connection.id,
    snapshot.accounts.map((account) => account.providerAccountId),
    { closedAt: now },
  );
  await repository.upsertTransactions(
    db,
    connection.id,
    [...snapshot.transactions, ...removed.found],
    { syncedAt: now },
  );
  await repository.markTransactionsRemoved(db, connection.id, removed.removals, {
    removedAt: now,
  });
  await carryToReplacements(repository, db, connection, now);
  await repository.markSynced(db, connection.id, {
    syncedAt: now,
    error: null,
    providerUpdatedAt: read.providerUpdatedAt,
  });
  return { heldOut, lookAlikes };
}

// The first read of an item. A listing too long to page through on the usual
// twelve-month window is retried once, narrowed to the previous month (#84):
// without this, an item with a very long history could never be connected at
// all. The caller persists the narrowed date so the daily job starts there too.
async function readNewItem(
  client: ProviderClient,
  providerItemId: string,
  now: Date,
  connectionLabel: string,
): Promise<{ snapshot: ConnectionSnapshot; narrowedSince: string | null }> {
  const read = async (since: string) => {
    const accounts = await listProviderAccounts(client, providerItemId);
    const plan = planReads(accounts, () => ({ kind: "backfill", since, createdSince: null }));
    return readTransactions(client, accounts, plan, connectionLabel);
  };
  const since = transactionsSince(now, null);
  try {
    return { snapshot: await read(since), narrowedSince: null };
  } catch (error) {
    if (!(error instanceof ProviderListingTooLongError)) {
      throw error;
    }
    const narrowedSince = narrowedFirstSyncSince(now);
    return { snapshot: await read(narrowedSince), narrowedSince };
  }
}

async function findOwnClash(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  snapshot: ConnectionSnapshot,
  now: Date,
): Promise<SameAccountsRefusal | undefined> {
  const incoming = incomingAccounts(snapshot);
  if (incoming.length === 0) {
    return undefined;
  }
  const own = await repository.listAccountsToCompare(db, {
    like: incoming,
    since: transactionsSince(now, null),
  });
  const pairs = findSameAccounts(
    own.map((each) => each.account),
    incoming,
  );
  const pair = pairs.find((each) => each.evidence === "rows") ?? pairs[0];
  const holder = own.find((each) => each.account.key === pair?.storedKey);
  return pair && holder
    ? {
        status: pair.evidence === "rows" ? "same_connection" : "similar_connection",
        institutionName: holder.institutionName,
      }
    : undefined;
}

// Every provider read happens before the first write, and the writes share
// one transaction, so neither a provider failure nor a database failure
// leaves a half-synced connection behind. A concurrent submit of the same
// item waits on the owner's row and then finds the connection the first one
// made; one that a swap took meanwhile is only caught by the unique index.
async function establishConnection(
  client: ProviderClient,
  repository: SyncUserRepository,
  db: Database,
  input: {
    providerItemId: string;
    consentId: string;
    userId: string;
    household: HouseholdScope;
    institutionName?: string;
    confirmedSeparate?: boolean;
  },
): Promise<ConnectionOutcome> {
  const alreadyConnected = async (on: DatabaseOrTransaction) => {
    const holder = await repository.findConnectionByItem(on, PROVIDER_KIND, input.providerItemId);
    return holder
      ? { status: "already_connected" as const, institutionName: holder.institutionName }
      : undefined;
  };
  const existing = await alreadyConnected(db);
  if (existing) {
    return existing;
  }

  const syncedAt = new Date();
  let described;
  let first;
  try {
    described = await client.describeConnection(input.providerItemId);
    if (described.status === "not_found") {
      return { status: "item_not_found" };
    }
    if (described.connection.needsReauthorization) {
      return { status: "reauthorization_required" };
    }
    if (described.connection.isUpdating) {
      return { status: "still_loading" };
    }
    first = await readNewItem(client, input.providerItemId, syncedAt, "being added");
  } catch (error) {
    if (isProviderFailure(error)) {
      return { status: "provider_unavailable" };
    }
    throw error;
  }
  const { snapshot, narrowedSince } = first;

  const institution = described.connection;
  try {
    return await db.transaction(async (tx): Promise<ConnectionOutcome> => {
      await repository.lockOwner(tx);
      const raced = await alreadyConnected(tx);
      if (raced) {
        return raced;
      }
      const clash = await findOwnClash(repository, tx, snapshot, syncedAt);
      if (clash && (clash.status === "same_connection" || !input.confirmedSeparate)) {
        return clash;
      }
      const connectionId = await repository.createConnection(tx, {
        provider: PROVIDER_KIND,
        providerItemId: input.providerItemId,
        institutionName: input.institutionName ?? institution.institutionName,
        institutionProviderId: institution.institutionProviderId,
        consentId: input.consentId,
        defaultHousehold: input.household,
      });
      const stored = await upsertSnapshotAccounts(
        repository,
        tx,
        { id: connectionId, userId: input.userId },
        snapshot,
        syncedAt,
      );
      await repository.upsertTransactions(tx, connectionId, snapshot.transactions, { syncedAt });
      await repository.markSynced(tx, connectionId, {
        syncedAt,
        error: null,
        providerUpdatedAt: institution.lastUpdatedAt,
      });
      if (narrowedSince) {
        await repository.narrowFirstSync(tx, connectionId, narrowedSince);
      }
      return { status: "ok", connectionId, ...stored };
    });
  } catch {
    return (await alreadyConnected(db)) ?? { status: "failed" };
  }
}

type StoredCredentialsOutcome = Outcome<
  { credentials: ProviderCredentials },
  "no_credentials" | "credentials_unreadable"
>;

async function loadStoredCredentials(
  repository: SyncUserRepository,
  db: Database,
  encryptionKey: string,
  userId: string,
): Promise<StoredCredentialsOutcome> {
  const stored = await repository.getCredential(db);
  if (!stored) {
    return { status: "no_credentials" };
  }
  let credentials: ProviderCredentials;
  try {
    credentials = deserializeCredentials(stored.ciphertext, encryptionKey, userId);
  } catch (error) {
    if (isUnreadableCredentialsFailure(error)) {
      return { status: "credentials_unreadable" };
    }
    throw error;
  }
  return { status: "ok", credentials };
}

type ProviderSessionOutcome = Outcome<
  { client: ProviderClient },
  "invalid_credentials" | "provider_unavailable"
>;

async function openProviderSession(
  provider: DataProvider,
  credentials: ProviderCredentials,
): Promise<ProviderSessionOutcome> {
  try {
    return await provider.authenticate(credentials);
  } catch (error) {
    if (isProviderFailure(error)) {
      return { status: "provider_unavailable" };
    }
    throw error;
  }
}

export type ConnectProviderOutcome =
  | ({ status: "ok" } & EstablishedConnection)
  | SimpleOutcome<
      | "consent_required"
      | "rate_limited"
      | "invalid_credentials"
      | "provider_unavailable"
      | "failed"
    >
  | { status: "credentials_saved"; institutionName: string }
  | (ItemRefusal & { credentialsSaved: true });

// The wizard's last step: validate the pasted credentials against the
// provider, store them encrypted, then create and sync the first connection.
// The credentials are saved even if the item lookup fails afterwards: they
// were proven valid, and the next attempt only needs the item id.
export async function connectProvider(
  input: ConnectProviderFormInput,
  session: HouseholdSession,
  db: Database,
  deps: SyncDeps,
): Promise<ConnectProviderOutcome> {
  const repository = createSyncUserRepository(userScope(session));
  if (!(await findUsableConsent(repository, db, input.consentId))) {
    return { status: "consent_required" };
  }
  if (!(await reserveAuthAttempt(repository, db))) {
    return { status: "rate_limited" };
  }

  const credentials: ProviderCredentials = {
    clientId: input.clientId,
    clientSecret: input.clientSecret,
  };
  const authenticated = await openProviderSession(deps.provider, credentials);
  if (authenticated.status !== "ok") {
    return { status: authenticated.status };
  }

  try {
    await repository.saveCredential(db, {
      provider: PROVIDER_KIND,
      ciphertext: serializeCredentials(credentials, deps.encryptionKey, session.userId),
      validatedAt: new Date(),
    });
  } catch {
    return { status: "failed" };
  }

  const established = await establishConnection(authenticated.client, repository, db, {
    providerItemId: input.providerItemId,
    consentId: input.consentId,
    userId: session.userId,
    household: householdScope(session),
    institutionName: input.institutionName,
    confirmedSeparate: input.confirmedSeparate,
  });
  switch (established.status) {
    case "ok":
      return established;
    case "already_connected":
      return { status: "credentials_saved", institutionName: established.institutionName };
    case "item_not_found":
    case "reauthorization_required":
    case "still_loading":
    case "provider_unavailable":
    case "failed":
    case "same_connection":
    case "similar_connection":
      return { ...established, credentialsSaved: true };
  }
}

export type AddConnectionOutcome =
  | ConnectionOutcome
  | SimpleOutcome<
      "no_credentials" | "credentials_unreadable" | "rate_limited" | "invalid_credentials"
    >;

// Adds another item under the stored credentials. A fresh consent row is
// recorded for it: consent is per connection (ADR-0008), and the dialog
// repeats the checkbox rather than reusing one accepted for another bank.
export async function addConnection(
  input: AddConnectionFormInput,
  session: HouseholdSession,
  db: Database,
  deps: SyncDeps,
): Promise<AddConnectionOutcome> {
  const repository = createSyncUserRepository(userScope(session));
  const stored = await loadStoredCredentials(repository, db, deps.encryptionKey, session.userId);
  if (stored.status !== "ok") {
    return { status: stored.status };
  }
  if (!(await reserveAuthAttempt(repository, db))) {
    return { status: "rate_limited" };
  }

  const authenticated = await openProviderSession(deps.provider, stored.credentials);
  if (authenticated.status !== "ok") {
    return { status: authenticated.status };
  }

  const consent = await acceptConsent(session, db);
  if (consent.status !== "ok") {
    return { status: "failed" };
  }

  return establishConnection(authenticated.client, repository, db, {
    providerItemId: input.providerItemId,
    consentId: consent.consentId,
    userId: session.userId,
    household: householdScope(session),
    institutionName: input.institutionName,
    confirmedSeparate: input.confirmedSeparate,
  });
}

export type AccountCounts = { accounts: number; investments: number };

export type ReplaceConnectionItemOutcome =
  | ({ status: "ok"; closed: AccountCounts; arrived: AccountCounts } & HouseholdOverlap)
  | { status: "already_connected"; institutionName: string }
  | SimpleOutcome<
      | "current_item"
      | "not_found"
      | "no_credentials"
      | "credentials_unreadable"
      | "rate_limited"
      | "invalid_credentials"
      | "item_not_found"
      | "reauthorization_required"
      | "still_loading"
      | "different_accounts"
      | "provider_unavailable"
      | "failed"
    >;

function countAccounts(accounts: readonly Pick<ReconnectedAccount, "type">[]): AccountCounts {
  const investments = accounts.filter((account) => account.type === "investment").length;
  return { accounts: accounts.length - investments, investments };
}

// What a swap ends and what it brings, which members see as marks gone.
function replacementChanges(
  held: readonly StoredReconnectedAccount[],
  incoming: readonly ReconnectedAccount[],
  matches: readonly ReconnectedAccountMatch[],
): { closed: AccountCounts; arrived: AccountCounts } {
  const matchedStored = new Set(matches.map((match) => match.storedKey));
  const matchedIncoming = new Set(matches.map((match) => match.incomingKey));
  const storedKeys = new Set(held.map((account) => account.key));
  const incomingKeys = new Set(incoming.map((account) => account.key));
  return {
    closed: countAccounts(
      held.filter(
        (account) =>
          !account.closed && !matchedStored.has(account.key) && !incomingKeys.has(account.key),
      ),
    ),
    arrived: countAccounts(
      incoming.filter(
        (account) => !matchedIncoming.has(account.key) && !storedKeys.has(account.key),
      ),
    ),
  };
}

// A Meu Pluggy authorization granted again can come back as another item, with
// new account and transaction ids. The connection takes it and keeps its rows,
// and with them everything members chose. It can bring accounts of another
// bank, so the caller has had consent given again, and it is recorded with the
// swap (ADR-0008). An item whose accounts do not look like these changes
// nothing.
export async function replaceConnectionItem(
  input: ReplaceConnectionItemFormInput,
  session: CurrentSession,
  db: Database,
  deps: SyncDeps,
  now: Date = new Date(),
): Promise<ReplaceConnectionItemOutcome> {
  const repository = createSyncUserRepository(userScope(session));
  const connection = await repository.findConnection(db, input.connectionId);
  if (!connection) {
    return { status: "not_found" };
  }
  const stored = await loadStoredCredentials(repository, db, deps.encryptionKey, session.userId);
  if (stored.status !== "ok") {
    return { status: stored.status };
  }
  if (!(await reserveAuthAttempt(repository, db))) {
    return { status: "rate_limited" };
  }
  const authenticated = await openProviderSession(deps.provider, stored.credentials);
  if (authenticated.status !== "ok") {
    return { status: authenticated.status };
  }
  const { client } = authenticated;
  const { providerItemId } = input;
  const findByNewItem = () => repository.findConnectionByItem(db, PROVIDER_KIND, providerItemId);
  const holder = await findByNewItem();
  if (holder) {
    return holder.id === connection.id
      ? { status: "current_item" }
      : { status: "already_connected", institutionName: holder.institutionName };
  }

  let institution: ProviderConnection;
  let first;
  try {
    const described = await client.describeConnection(providerItemId);
    if (described.status === "not_found") {
      return { status: "item_not_found" };
    }
    institution = described.connection;
    if (institution.needsReauthorization) {
      return { status: "reauthorization_required" };
    }
    if (institution.isUpdating) {
      return { status: "still_loading" };
    }
    first = await readNewItem(client, providerItemId, now, connection.id);
  } catch (error) {
    if (isProviderFailure(error)) {
      console.warn(
        `sync: reading a new item for connection ${connection.id} failed (${providerFailureDetail(error)})`,
      );
      return { status: "provider_unavailable" };
    }
    throw error;
  }
  const { snapshot, narrowedSince } = first;

  try {
    return await db.transaction(async (tx): Promise<ReplaceConnectionItemOutcome> => {
      await repository.lockConnectionItem(tx, connection.id, connection.providerItemId);
      // The whole window even after a narrowed read: the rows it did not reach
      // are what say where the replaced item's history ends.
      const windowStart = transactionsSince(now, null);
      const held = await repository.listReconnectionAccounts(tx, connection.id, windowStart);
      const incoming = incomingAccounts(snapshot);
      const match = matchReconnectedItem(held, incoming, windowStart);
      if (match.status !== "ok") {
        return { status: match.status };
      }
      await repository.replaceItem(tx, connection.id, {
        providerItemId,
        institutionProviderId: institution.institutionProviderId,
        replacedAt: now,
        consent: { scopeVersion: CONSENT_SCOPE_VERSION, scopeText: currentConsentScopeText() },
      });
      await repository.adoptProviderIds(tx, connection.id, match.accounts);
      if (narrowedSince) {
        await repository.narrowFirstSync(tx, connection.id, narrowedSince);
      }
      const removals = match.accounts
        .filter((account) => account.missing.length > 0)
        .map((account) => ({
          providerAccountId: account.incomingKey,
          providerTransactionIds: account.missing,
        }));
      const overlap = await writeSnapshot(
        repository,
        tx,
        { id: connection.id, userId: session.userId },
        snapshot,
        { found: [], removals },
        { now, providerUpdatedAt: institution.lastUpdatedAt },
      );
      return { status: "ok", ...replacementChanges(held, incoming, match.accounts), ...overlap };
    });
  } catch (error) {
    if (error instanceof ConnectionNotOwnedError) {
      return { status: "not_found" };
    }
    const raced = await findByNewItem();
    if (raced) {
      return { status: "already_connected", institutionName: raced.institutionName };
    }
    console.warn(
      `sync: replacing the item of connection ${connection.id} failed (${errorName(error)})`,
    );
    return { status: "failed" };
  }
}

export type RemoveCredentialsOutcome = SimpleOutcome<"ok" | "not_found" | "failed">;

// Destroys the credential row and nothing else: connections and their
// accounts stay until deleted, sync merely has nothing to authenticate with.
export async function removeCredentials(
  session: CurrentSession,
  db: Database,
): Promise<RemoveCredentialsOutcome> {
  try {
    const deleted = await createSyncUserRepository(userScope(session)).deleteCredential(db);
    return { status: deleted ? "ok" : "not_found" };
  } catch {
    return { status: "failed" };
  }
}

export type DeleteConnectionOutcome = SimpleOutcome<"ok" | "not_found" | "failed">;

export async function deleteConnection(
  connectionId: string,
  session: CurrentSession,
  db: Database,
): Promise<DeleteConnectionOutcome> {
  try {
    const deleted = await createSyncUserRepository(userScope(session)).deleteConnection(
      db,
      connectionId,
    );
    return { status: deleted ? "ok" : "not_found" };
  } catch {
    return { status: "failed" };
  }
}

export type RenameConnectionOutcome = SimpleOutcome<"ok" | "not_found" | "failed">;

// Renames only what Feudo shows for the connection: Pluggy never exposes the
// underlying bank for a MeuPluggy item (#69), so this is the one place a
// member corrects it, at connect time or any time after.
export async function renameConnection(
  input: RenameConnectionFormInput,
  session: CurrentSession,
  db: Database,
): Promise<RenameConnectionOutcome> {
  try {
    const renamed = await createSyncUserRepository(userScope(session)).renameConnection(
      db,
      input.connectionId,
      input.institutionName,
    );
    return { status: renamed ? "ok" : "not_found" };
  } catch {
    return { status: "failed" };
  }
}

export type RelabelAccountOutcome = SimpleOutcome<"ok" | "not_found" | "future_date" | "failed">;

export async function relabelAccount(
  input: RelabelAccountFormInput,
  session: HouseholdSession,
  db: Database,
  now: Date = new Date(),
): Promise<RelabelAccountOutcome> {
  try {
    const scope = householdScope(session);
    if (input.label === "shared") {
      const settings = await getHouseholdSettings(scope, db);
      if (input.sharedSince > localDateOf(now, settings?.timeZone ?? DEFAULT_TIME_ZONE)) {
        return { status: "future_date" };
      }
    }
    const updated = await createHouseholdAccountsRepository(scope, userScope(session)).relabel(
      db,
      input,
    );
    return { status: updated ? "ok" : "not_found" };
  } catch {
    return { status: "failed" };
  }
}

export type MoveAccountOutcome =
  | SimpleOutcome<"ok" | "not_found" | "not_member" | "failed">
  | { status: "already_in_household"; personName: string; holderClosed: boolean };

async function findHolderThere(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  destination: HouseholdScope,
  userId: string,
  accountId: string,
  account: AccountToMove,
  now: Date,
): Promise<ComparableAccount | undefined> {
  const household = createHouseholdAccountsRepository(destination, scopeForUser(userId));
  await household.lockAccounts(db);
  const comparison = { like: [account], since: transactionsSince(now, null) };
  const [moving] = await repository.listAccountsToCompare(db, { ...comparison, accountId });
  if (!moving) {
    return undefined;
  }
  const held = await household.listAccountsToCompare(db, {
    ...comparison,
    excludingConnectionId: account.connectionId,
  });
  // Both ways: either one may have stopped syncing before the other.
  const holders = held.filter((each) =>
    [
      ...findSameAccounts([each.account], [moving.account]),
      ...findSameAccounts([moving.account], [each.account]),
    ].some((pair) => pair.evidence === "rows"),
  );
  return holders.find((each) => !each.account.closed) ?? holders[0];
}

// Any household the owner belongs to, not only the active one: an account
// left without a household when its owner departed has to be reachable from
// wherever that owner works now (#13).
export async function moveAccount(
  input: MoveAccountFormInput,
  session: CurrentSession,
  db: Database,
  now: Date = new Date(),
): Promise<MoveAccountOutcome> {
  const repository = createSyncUserRepository(userScope(session));
  try {
    return await db.transaction(async (tx): Promise<MoveAccountOutcome> => {
      const source = await repository.findAccountHouseholdId(tx, input.accountId);
      const locked = [input.householdId, ...(source ? [source] : [])];
      await repository.lockMemberships(tx, locked);
      const destination = await lockMembershipScope(tx, session.userId, input.householdId);
      if (!destination) {
        return { status: "not_member" };
      }
      const account = await repository.lockAccountToMove(tx, input.accountId);
      if (!account) {
        return { status: "not_found" };
      }
      if (account.householdId && !locked.includes(account.householdId)) {
        return { status: "failed" };
      }
      if (account.householdId !== destination.householdId) {
        const holder = await findHolderThere(
          repository,
          tx,
          destination,
          session.userId,
          input.accountId,
          account,
          now,
        );
        if (holder) {
          return {
            status: "already_in_household",
            personName: holder.connectedByName,
            holderClosed: holder.account.closed,
          };
        }
      }
      return { status: await repository.moveAccount(tx, input.accountId, destination) };
    });
  } catch {
    return { status: "failed" };
  }
}

// Whether a deadline abort is the connection's own fault: `too_slow` when it
// got its own full per-connection slice (the run's abort fired no sooner
// than that slice was scheduled to) and still didn't finish, so its own
// listing is likely the reason and narrowing its next first sync helps;
// `timed_out` when the run itself was close enough to its deadline that the
// connection's own slice was cut short before it started, which is about
// where it landed in the queue, not its size.
function abortedFailureStatus(hadFullSlice: boolean): "too_slow" | "timed_out" {
  return hadFullSlice ? "too_slow" : "timed_out";
}

type ConnectionSyncOutcome = SimpleOutcome<"ok" | ConnectionSyncFailure>;

type CredentialsOutcome = Outcome<{ credentials: ProviderCredentials }, ConnectionSyncFailure>;

type CredentialsCache = Map<string, CredentialsOutcome>;

// Only the decrypted credentials are cached per user: a run's connections
// share one owner's secret but each gets its own abort signal (see
// syncAllConnections's maxConnectionSliceMs), so authenticating happens
// fresh per connection rather than once per user. One extra POST to the
// provider per connection is the cost of a signal that actually bounds that
// connection alone.
async function credentialsFor(
  cache: CredentialsCache,
  repository: SyncUserRepository,
  userId: string,
  db: Database,
  deps: SyncDeps,
): Promise<CredentialsOutcome> {
  const cached = cache.get(userId);
  if (cached) {
    return cached;
  }
  const outcome = await loadStoredCredentials(repository, db, deps.encryptionKey, userId);
  cache.set(userId, outcome);
  return outcome;
}

// A rejected secret is a fact about the user, not the connection: once the
// provider has said so once this run, every other connection under the same
// user is skipped straight to the same status, saving a POST per connection
// for a secret that isn't going to become valid mid-run.
type InvalidCredentialsCache = Set<string>;

// Authenticating is itself a provider read and can be the one a connection's
// own slice catches in flight, so it is classified the same way a read is
// rather than through openProviderSession (which the wizard, never subject
// to a run deadline, still uses unchanged).
async function providerSessionFor(
  credentials: CredentialsCache,
  invalidCredentials: InvalidCredentialsCache,
  repository: SyncUserRepository,
  userId: string,
  db: Database,
  deps: SyncDeps,
  signal: AbortSignal,
  hadFullSlice: boolean,
): Promise<Outcome<{ client: ProviderClient }, ConnectionSyncFailure>> {
  const stored = await credentialsFor(credentials, repository, userId, db, deps);
  if (stored.status !== "ok") {
    return stored;
  }
  if (invalidCredentials.has(userId)) {
    return { status: "invalid_credentials" };
  }
  try {
    const outcome = await deps.provider.authenticate(stored.credentials, { signal });
    if (outcome.status === "invalid_credentials") {
      invalidCredentials.add(userId);
    }
    return outcome;
  } catch (error) {
    if (error instanceof ProviderReadAbortedError) {
      return { status: abortedFailureStatus(hadFullSlice) };
    }
    if (isProviderFailure(error)) {
      return { status: "provider_unavailable" };
    }
    throw error;
  }
}

// Feudo never asks the provider to re-read the bank: Meu Pluggy refreshes
// the connection every 24 hours on its own and a proxy item cannot be
// updated without the user's MFA (ADR-0005). Each account's window depends on
// whether its ledger already holds history (accountReadWindow).
// An expired authorization answers every read with an empty list, so it is
// checked before anything else is read: nothing may be closed or removed.
async function syncConnection(
  client: ProviderClient,
  repository: SyncUserRepository,
  db: Database,
  connection: ConnectionToSync,
  now: Date,
  hadFullSlice: boolean,
): Promise<ConnectionSyncOutcome> {
  const { rereadSince } = connection;
  let snapshot: ConnectionSnapshot;
  let removed: Removals;
  let described: ProviderConnection;
  let readsBackfill = false;
  let wideRead = false;
  // A re-read or a wide read is not repeated by the next run, which can narrow.
  const mayNarrow = () => rereadSince === null && !wideRead && readsBackfill;
  try {
    const history = await repository.listAccountsWithHistory(db, connection.id);
    readsBackfill = history.size === 0;
    const outcome = await client.describeConnection(connection.providerItemId);
    if (outcome.status === "not_found") {
      return { status: "item_not_found" };
    }
    described = outcome.connection;
    if (described.needsReauthorization) {
      return { status: "reauthorization_required" };
    }
    wideRead =
      connection.lastSyncedAt !== null &&
      history.size > 0 &&
      isWideReadDue(now, connection.wideReadAttemptedAt);
    // Stamped before reading: whatever fails in a wide read must not make every
    // later sync fail the same way, so a failed one waits for its next week.
    if (wideRead) {
      await repository.recordWideReadAttempt(db, connection.id, now);
    }
    const accounts = await listProviderAccounts(client, connection.providerItemId);
    const plan = planReads(accounts, (account) =>
      accountReadWindow({
        hasHistory: history.has(account.providerAccountId),
        now,
        lastSyncedAt: connection.lastSyncedAt,
        firstSyncSince: connection.firstSyncSince,
        rereadSince,
        connectedAt: connection.itemReplacedAt ?? connection.createdAt,
        wideRead,
      }),
    );
    readsBackfill = plan.some(({ window }) => window.kind === "backfill");
    snapshot = await readTransactions(client, accounts, plan, connection.id);
    removed = await reconcileTransactions(
      client,
      repository,
      db,
      connection.id,
      snapshot.reads,
      now,
      connection.itemReplacedAt,
    );
  } catch (error) {
    if (error instanceof ConnectionNotOwnedError) {
      throw error;
    }
    if (error instanceof ProviderReadAbortedError) {
      const status = abortedFailureStatus(hadFullSlice);
      console.warn(
        `sync: reading connection ${connection.id} was aborted by the run deadline (${status})`,
      );
      if (mayNarrow() && shouldNarrowFirstSync(status, connection.lastSyncError)) {
        await repository.narrowFirstSync(
          db,
          connection.id,
          narrowedFirstSyncSince(now),
          connection.providerItemId,
        );
      }
      // A re-read too big to finish would otherwise replace the daily read forever.
      if (rereadSince !== null && status === "too_slow") {
        await repository.clearRereadSince(db, connection.id, rereadSince);
      }
      return { status };
    }
    if (error instanceof ProviderListingTooLongError) {
      console.warn(
        `sync: connection ${connection.id}'s ${endpointCollection(error.endpoint)} listing exceeded the page cap`,
      );
      if (mayNarrow() && shouldNarrowFirstSync("listing_too_long", connection.lastSyncError)) {
        await repository.narrowFirstSync(
          db,
          connection.id,
          narrowedFirstSyncSince(now),
          connection.providerItemId,
        );
      }
      if (rereadSince !== null) {
        await repository.clearRereadSince(db, connection.id, rereadSince);
      }
      return { status: "listing_too_long" };
    }
    if (isProviderFailure(error)) {
      console.warn(
        `sync: reading connection ${connection.id} from the provider failed (${providerFailureDetail(error)})`,
      );
      return { status: "provider_unavailable" };
    }
    throw error;
  }

  try {
    await db.transaction(async (tx) => {
      await repository.lockConnectionItem(tx, connection.id, connection.providerItemId);
      await writeSnapshot(repository, tx, connection, snapshot, removed, {
        now,
        providerUpdatedAt: described.lastUpdatedAt,
      });
      if (rereadSince !== null) {
        await repository.clearRereadSince(tx, connection.id, rereadSince);
      }
    });
    return { status: "ok" };
  } catch (error) {
    if (error instanceof ConnectionNotOwnedError || error instanceof ConnectionItemChangedError) {
      throw error;
    }
    console.warn(`sync: writing a connection's snapshot failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

// Best effort by the notifier's own contract: it never throws (ADR-0012).
async function notifyIfRepeatedFailure(
  db: Database,
  deps: SyncDeps,
  connection: ConnectionToSync,
  consecutiveFailures: number,
  failure: ConnectionSyncFailure,
): Promise<void> {
  if (!reachedRepeatedFailure(consecutiveFailures, failure)) {
    return;
  }
  await deps.notifier.notifyUser(
    db,
    { userId: connection.userId },
    {
      kind: "sync_failing",
      connectionId: connection.id,
      institutionName: connection.institutionName,
    },
  );
}

export type ConnectionsSyncResult = {
  ok: boolean;
  synced: number;
  failed: number;
  gone: number;
  unreached: number;
};

// About one provider request timeout (PROVIDER_REQUEST_TIMEOUT_MS): starting
// a connection with less than this left on the clock would almost certainly
// time it out before its first read returns, so it is better left for the
// next run.
const MIN_CONNECTION_SLICE_MS = PROVIDER_REQUEST_TIMEOUT_MS;

// The daily job (ADR-0005): every connection, under its owner's own scope and
// credentials, one after the other, until the run's deadline. The run is
// reported as failed only when at least one connection was attempted and
// none of them synced, so one member's revoked credentials — or everything
// being deleted or unreached — does not turn every household's daily run
// red. `now` anchors the sync windows; `deadline` and `clock` are the run's
// own wall-clock budget and both default off the real clock regardless of
// `now`, so a test can hold `now` on a fixed date for window assertions
// without also having to fake the deadline check on every call. Every
// wall-clock reading in the run — every connection's own timer, every
// per-connection check — comes from this one `clock`, never `Date.now()`
// directly.
//
// Each connection gets its own AbortController, timed to at most half the
// run's total budget (maxConnectionSliceMs below): a single connection that
// has gone slow at the provider would otherwise sort first every run (see
// listConnectionsToSync) and could hold the whole run's clock, starving
// every connection behind it forever. Bounding each connection to at most
// half the run means a stuck connection costs at most half a run; the other
// half still rotates through the rest, since listConnectionsToSync orders by
// when a connection was last attempted, not by whether it last succeeded.
export async function syncAllConnections(
  db: Database,
  deps: SyncDeps,
  options: SyncRunOptions,
): Promise<ConnectionsSyncResult> {
  return syncConnections(db, deps, await listConnectionsToSync(db), options);
}

type SyncRunOptions = { now?: Date; deadline: Date; clock?: () => Date };

// One run over a given work list: the daily job's (every connection) or a
// household's manual sync (the connections with an account there). Both
// share the same deadline, slices, queue stamping and failure recording.
async function syncConnections(
  db: Database,
  deps: SyncDeps,
  connections: ConnectionToSync[],
  options: SyncRunOptions,
): Promise<ConnectionsSyncResult> {
  const now = options.now ?? new Date();
  const clock = options.clock ?? (() => new Date());
  const deadline = options.deadline;
  const runStartedAt = clock();
  const totalBudgetMs = deadline.getTime() - runStartedAt.getTime();
  const maxConnectionSliceMs = totalBudgetMs / 2;

  const credentials: CredentialsCache = new Map();
  const invalidCredentials: InvalidCredentialsCache = new Set();

  let synced = 0;
  let failed = 0;
  let gone = 0;
  let unreached = 0;
  for (let index = 0; index < connections.length; index += 1) {
    // This connection's own reading of the clock, reused below to stamp
    // last_sync_attempted_at: two connections attempted in the same run get
    // their real, distinct order rather than the run's one shared instant.
    const attemptedAt = clock();
    const remainingMs = deadline.getTime() - attemptedAt.getTime();
    if (remainingMs < MIN_CONNECTION_SLICE_MS) {
      unreached += connections.length - index;
      break;
    }
    const connection = connections[index];
    if (!connection) {
      continue;
    }
    const sliceMs = Math.min(remainingMs, maxConnectionSliceMs);
    // Whether this connection got its own full slice, or less because the
    // run itself was close to its deadline when its turn came: see
    // abortedFailureStatus. Computed against the slice it actually got, not
    // the raw time left, so the two can never drift apart.
    const hadFullSlice = sliceMs === maxConnectionSliceMs;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, sliceMs);
    const repository = createSyncUserRepository(scopeForUser(connection.userId));
    try {
      // Stamped before any provider call: this is what rotates the queue
      // (listConnectionsToSync), so every connection gets a turn regardless
      // of how this one ends. A delete racing this write is the same
      // ConnectionNotOwnedError as any other write here, caught below.
      await repository.recordSyncAttempt(db, connection.id, attemptedAt);
      const session = await providerSessionFor(
        credentials,
        invalidCredentials,
        repository,
        connection.userId,
        db,
        deps,
        controller.signal,
        hadFullSlice,
      );
      const outcome =
        session.status === "ok"
          ? await syncConnection(session.client, repository, db, connection, now, hadFullSlice)
          : session;
      if (outcome.status === "ok") {
        synced += 1;
      } else {
        // Recorded before counting it as failed: a delete racing this
        // write (#79) throws ConnectionNotOwnedError, and the connection
        // belongs in `gone`, not double-counted here too.
        const consecutiveFailures = await repository.recordSyncFailure(
          db,
          connection.id,
          outcome.status,
          connection.providerItemId,
        );
        failed += 1;
        await notifyIfRepeatedFailure(db, deps, connection, consecutiveFailures, outcome.status);
      }
    } catch (error) {
      if (error instanceof ConnectionNotOwnedError || error instanceof ConnectionItemChangedError) {
        console.warn(
          `sync: connection ${connection.id} was deleted or had its item replaced mid-run`,
        );
        gone += 1;
      } else {
        // Anything else — a transient DB error on either write above, a bug
        // in a provider implementation — is this one connection's problem,
        // not the run's: counted and logged by id only, so the rest of the
        // queue still gets its turn instead of the whole run coming back as
        // one opaque `{ error }` (runConnectionsSyncStep).
        console.warn(`sync: connection ${connection.id} failed unexpectedly (${errorName(error)})`);
        try {
          // Best-effort, so the row says why on the next look (CONTEXT.md):
          // if this write itself fails too — including a delete racing it —
          // the connection is still counted failed, once, below; it is
          // never also counted gone for a race on this recovery write.
          const consecutiveFailures = await repository.recordSyncFailure(
            db,
            connection.id,
            "failed",
            connection.providerItemId,
          );
          await notifyIfRepeatedFailure(db, deps, connection, consecutiveFailures, "failed");
        } catch {
          // Swallowed: already logged above, and failed is counted either way.
        }
        failed += 1;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: synced > 0 || failed === 0, synced, failed, gone, unreached };
}

export const MANUAL_SYNCS_PER_DAY = 3;

export type ManualSyncQuota = { limit: number; used: number; remaining: number };

function quotaFrom(used: number): ManualSyncQuota {
  return {
    limit: MANUAL_SYNCS_PER_DAY,
    used,
    remaining: Math.max(0, MANUAL_SYNCS_PER_DAY - used),
  };
}

export async function getManualSyncQuota(
  household: HouseholdScope,
  db: Database,
  options: { now: Date; timeZone: string },
): Promise<ManualSyncQuota> {
  const used = await createManualSyncQuotaRepository(household).countOn(
    db,
    localDateOf(options.now, options.timeZone),
  );
  return quotaFrom(used);
}

export type HouseholdSyncOutcome =
  | ({ status: "ok" | "partial" | "failed" } & ManualSyncQuota)
  | { status: "nothing_to_sync" | "quota_exhausted" };

// A run where every connection was deleted mid-run read nothing, so it is not
// reported as a success.
function householdSyncStatus(result: ConnectionsSyncResult): "ok" | "partial" | "failed" {
  if (result.synced === 0) {
    return "failed";
  }
  return result.failed === 0 && result.unreached === 0 ? "ok" : "partial";
}

// A member's "Sincronizar agora" (ADR-0005): re-reads every connection with
// an account in the session's household, each under its own owner's
// credentials, and spends one of the household's manual syncs for the day.
// A household with nothing to read spends nothing. The quota is spent before
// the read, so a run that fails still counts: it still cost the provider the
// same requests.
export async function syncHouseholdNow(
  session: HouseholdSession,
  db: Database,
  deps: SyncDeps,
  options: SyncRunOptions & { timeZone: string },
): Promise<HouseholdSyncOutcome> {
  const household = householdScope(session);
  const connections = await listHouseholdConnectionsToSync(db, household);
  if (connections.length === 0) {
    return { status: "nothing_to_sync" };
  }
  const reservation = await createManualSyncQuotaRepository(household).reserve(db, {
    localDay: localDateOf(options.now ?? new Date(), options.timeZone),
    triggeredBy: userScope(session),
    limit: MANUAL_SYNCS_PER_DAY,
  });
  if (!reservation.reserved) {
    return { status: "quota_exhausted" };
  }
  const result = await syncConnections(db, deps, connections, options);
  return { status: householdSyncStatus(result), ...quotaFrom(reservation.used) };
}

export type ConnectionsSyncStep = ConnectionsSyncResult | { error: string };

// Route.ts owns the function's real time limit (`maxDuration`) and passes it
// down as `budgetMs`; this is what the in-flight connection's write (which
// does not observe the deadline, so it must be short) and the JSON response
// need back once the last connection's read returns.
const RUN_HEADROOM_MS = 15_000;

// The Server Action's own budget. The page that renders the button
// (app/(app)/financas/contas/page.tsx) must export a maxDuration at least this long.
export const MANUAL_SYNC_BUDGET_MS = 60_000;

export async function runHouseholdSyncNow(
  session: HouseholdSession,
  db: Database,
  deps: SyncDeps,
): Promise<HouseholdSyncOutcome> {
  const settings = await getHouseholdSettings(householdScope(session), db);
  return syncHouseholdNow(session, db, deps, {
    deadline: new Date(Date.now() + MANUAL_SYNC_BUDGET_MS - RUN_HEADROOM_MS),
    timeZone: settings?.timeZone ?? DEFAULT_TIME_ZONE,
  });
}

export async function runConnectionsSyncStep(
  db: Database,
  options: { budgetMs: number },
): Promise<ConnectionsSyncStep> {
  try {
    return await syncAllConnections(db, createSyncDeps(), {
      deadline: new Date(Date.now() + options.budgetMs - RUN_HEADROOM_MS),
    });
  } catch (error) {
    return { error: errorName(error) };
  }
}
